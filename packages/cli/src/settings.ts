import { exec } from 'node:child_process'
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { Entry } from '@napi-rs/keyring'
import { type Credentials, NamewireError, type Plugin, type ProviderPlugin } from '@rishicds/namewire-core'
import { namewireHome } from '@rishicds/namewire-core/node'

/**
 * Everything the CLI remembers, in three places:
 *   OS keychain              credentials (never sent anywhere but the provider)
 *   ~/.namewire/config.json machine defaults: the base domain
 *   ./domains.config.ts      this project's choices: domain, target, provider, extra plugins
 */

// ── Credentials ──────────────────────────────────────────────────────────────

const SERVICE = 'namewire'

/**
 * Load `./.env` (where `login --env` writes keys) into process.env. Variables already set
 * in the environment win; a missing file is fine. Values are never printed.
 */
export function loadProjectEnv(cwd: string) {
  try {
    process.loadEnvFile(join(cwd, '.env'))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
  }
}

/** Env vars win (handy for scripts), then the keychain. `{}` for plugins that need no key. */
export function readCredentials(plugin: Plugin): Credentials | undefined {
  if (plugin.credentials.length === 0) return {}
  const fromEnv: Credentials = {}
  for (const f of plugin.credentials) {
    const v = f.env ? process.env[f.env] : undefined
    if (v) fromEnv[f.key] = v
  }
  const complete = (c: Credentials) => plugin.credentials.every((f) => f.optional || c[f.key])
  if (complete(fromEnv)) return fromEnv
  const stored = keychainGet(plugin.id)
  const merged = stored ? { ...stored, ...fromEnv } : undefined
  return merged && complete(merged) ? merged : undefined
}

/** A saved choice to sign in through the cloud's own command line. Holds no secret. */
export interface IamChoice {
  profile?: string
}

/**
 * `NAMEWIRE_IAM=aws,gcp` (servers and CI have no keychain) wins; then keys, then the choice
 * `login --iam` saved, so a key in the environment still beats anything stored.
 */
export function readIam(plugin: Plugin): IamChoice | undefined {
  if (plugin.kind !== 'provider' || !plugin.iam) return undefined
  if (process.env.NAMEWIRE_IAM?.split(',').some((id) => id.trim() === plugin.id)) return {}
  if (readCredentials(plugin)) return undefined
  const stored = keychainGet(plugin.id)
  return stored?.iam ? { profile: stored.profile } : undefined
}

/** Ask the cloud's command line for short-lived credentials. Nothing it returns is stored. */
export async function iamCredentials(plugin: ProviderPlugin, { profile }: IamChoice): Promise<Credentials> {
  const { iam } = plugin
  if (!iam) throw new NamewireError('VALIDATION', `${plugin.name} has no IAM sign-in.`)
  // It goes into a shell command (gcloud and az are .cmd files on Windows), so only plain names pass.
  if (profile && !/^\w[\w.@+-]*$/.test(profile))
    throw new NamewireError('VALIDATION', `"${profile}" is not a profile name namewire can use.`, {
      fix: 'Use a name made of letters, digits, dots, dashes and underscores (for Azure, the subscription ID).',
    })
  try {
    // From the home folder: cmd.exe looks in the current folder first, and a project could plant an aws.cmd there.
    const { stdout } = await promisify(exec)([iam.command, ...iam.args(profile)].join(' '), {
      cwd: homedir(),
      timeout: 30_000,
      windowsHide: true,
    })
    // Optional, non-secret settings (GOOGLE_CLOUD_PROJECT, AZURE_RESOURCE_GROUP) still come from the environment.
    const settings = plugin.credentials.flatMap((f) => {
      const v = f.optional && !f.secret && f.env ? process.env[f.env] : undefined
      return v ? [[f.key, v]] : []
    })
    return { ...iam.parse(stdout), ...Object.fromEntries(settings) }
  } catch (cause) {
    const said = String((cause as { stderr?: string }).stderr ?? '')
      .trim()
      .split('\n')
      .pop()
      ?.trim()
    throw new NamewireError(
      'AUTH_FAILED',
      `Could not sign in to ${plugin.name} with \`${iam.command}\`${said ? `: ${said}` : '.'}`,
      {
        fix: `Run \`${iam.signIn}\` in a terminal, then try again. This needs the \`${iam.command}\` command installed.`,
        cause,
      },
    )
  }
}

export async function saveCredentials(
  plugin: Plugin,
  creds: Credentials,
  opts: { env?: boolean; cwd: string },
) {
  if (opts.env) {
    const lines = plugin.credentials
      .filter((f) => f.env && creds[f.key])
      .map((f) => `${f.env}=${creds[f.key]}`)
    await appendFile(join(opts.cwd, '.env'), `\n# namewire: ${plugin.name}\n${lines.join('\n')}\n`)
    return '.env'
  }
  try {
    new Entry(SERVICE, plugin.id).setPassword(JSON.stringify(creds))
    return 'your OS keychain'
  } catch (cause) {
    throw new NamewireError('NOT_CONFIGURED', 'Could not save to the OS keychain.', {
      fix: 'Run `namewire login --env` to store the key in this folder’s .env file instead (keep it out of git).',
      cause,
    })
  }
}

export function forgetCredentials(plugin: Plugin) {
  try {
    new Entry(SERVICE, plugin.id).deletePassword()
  } catch {}
}

function keychainGet(id: string): Credentials | undefined {
  try {
    const raw = new Entry(SERVICE, id).getPassword()
    return raw ? (JSON.parse(raw) as Credentials) : undefined
  } catch {
    return undefined
  }
}

// ── Machine config ───────────────────────────────────────────────────────────

export interface GlobalConfig {
  /** Default domain: new projects get `<project>.<base>`. */
  base?: string
  /** The GitHub star question was answered (or an agent was given it): never ask on this machine again. */
  starAnswered?: boolean
}

const globalPath = () => join(namewireHome(), 'config.json')

export async function readGlobalConfig(): Promise<GlobalConfig> {
  try {
    return JSON.parse(await readFile(globalPath(), 'utf8')) as GlobalConfig
  } catch {
    return {}
  }
}

export async function writeGlobalConfig(config: GlobalConfig) {
  await mkdir(dirname(globalPath()), { recursive: true })
  await writeFile(globalPath(), `${JSON.stringify(config, null, 2)}\n`)
}

// ── Project config ───────────────────────────────────────────────────────────

export interface ProjectConfig {
  domain?: string
  provider?: string
  target?: { id: string; project: string }
  /** npm packages that default-export a namewire provider or target plugin. */
  plugins?: string[]
}

const projectPath = (cwd: string) => join(cwd, 'domains.config.ts')

/** Node 22.18+ imports .ts natively (type stripping), so the config needs no build step. */
export async function readProjectConfig(cwd: string): Promise<ProjectConfig> {
  try {
    const url = `${pathToFileURL(projectPath(cwd)).href}?t=${Date.now()}`
    const mod = (await import(url)) as { default?: ProjectConfig }
    return mod.default ?? {}
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ERR_MODULE_NOT_FOUND') return {}
    throw new NamewireError('VALIDATION', 'domains.config.ts could not be read.', {
      cause: e,
      fix: 'Fix the syntax error in domains.config.ts, or delete it.',
    })
  }
}

export async function writeProjectConfig(cwd: string, config: ProjectConfig) {
  const body = JSON.stringify(config, null, 2).replace(/"([a-zA-Z_]\w*)":/g, '$1:')
  await writeFile(
    projectPath(cwd),
    `// Written by \`namewire connect\` to remember your choices. Only read when a command runs.\nexport default ${body}\n`,
  )
}
