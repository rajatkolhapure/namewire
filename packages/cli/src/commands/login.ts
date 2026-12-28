import { type Credentials, NamewireError, type Plugin, type ProviderPlugin } from '@rishicds/namewire-core'
import { defineCommand } from 'citty'
import { openUrl } from '../flow.ts'
import { createRuntime, isProvider, type Runtime } from '../runtime.ts'
import { forgetCredentials, iamCredentials, readCredentials, readIam, saveCredentials } from '../settings.ts'
import { answer, createIo, emit, type Io, p, pc, reportError, task } from '../ui.ts'

export default defineCommand({
  meta: {
    name: 'login',
    description: 'Add and test keys for registrars, DNS hosts and platforms (stored in your OS keychain)',
  },
  args: {
    service: {
      type: 'positional',
      required: false,
      description: 'cloudflare, porkbun, spaceship, vercel, netlify, fly…',
    },
    env: { type: 'boolean', description: 'Store keys in ./.env instead of the OS keychain' },
    iam: {
      type: 'boolean',
      description: 'aws, gcp, azure: use the identity you are signed in with (SSO, role), storing no key',
    },
    profile: {
      type: 'string',
      description: 'With --iam: AWS profile, gcloud configuration or Azure subscription ID',
    },
    remove: { type: 'boolean', description: 'Forget the stored key for this service' },
    json: { type: 'boolean', description: 'Machine-readable output' },
  },
  async run({ args }) {
    const io = createIo(args)
    try {
      const rt = await createRuntime()
      const plugin = args.service ? findPlugin(rt, args.service) : await pickPlugin(rt, io)
      if (args.remove) {
        forgetCredentials(plugin)
        if (!io.json) p.log.success(`Forgot your ${plugin.name} key.`)
        return emit(io, { removed: plugin.id })
      }
      if (args.iam || args.profile) {
        if (args.env)
          throw new NamewireError('VALIDATION', '--env stores keys, and --iam has none to store.', {
            fix: `Set NAMEWIRE_IAM=${plugin.id} in the environment instead.`,
          })
        const storedIn = await loginWithIam(io, plugin, args.profile)
        return emit(io, { connected: plugin.id, storedIn })
      }
      const where = await loginTo(rt, io, plugin, { env: !!args.env })
      emit(io, { connected: plugin.id, storedIn: where })
    } catch (e) {
      reportError(io, e)
    }
  },
})

export function findPlugin(rt: Runtime, id: string): Plugin {
  const plugin = rt.pluginById(id.toLowerCase())
  if (!plugin) {
    throw new NamewireError('NOT_CONFIGURED', `namewire doesn't know "${id}" yet.`, {
      fix: `Pick one of: ${rt.plugins.map((x) => x.id).join(', ')}. Missing yours? Adding one is a small plugin, see CONTRIBUTING.md.`,
    })
  }
  return plugin
}

async function pickPlugin(rt: Runtime, io: Io): Promise<Plugin> {
  if (!io.interactive)
    throw new NamewireError('VALIDATION', 'Which service?', {
      fix: 'Pass it as an argument: `namewire login cloudflare`.',
    })
  const option = (x: Plugin) => ({
    value: x.id,
    label: x.name,
    hint:
      readCredentials(x) || readIam(x)
        ? pc.green('connected')
        : x.kind === 'provider'
          ? 'domain & DNS'
          : 'where your site runs',
  })
  const id = answer(
    await p.select({
      message: 'What do you want to connect?',
      options: [
        ...rt.plugins.filter(isProvider).map(option),
        ...rt.plugins.filter((x) => !isProvider(x)).map(option),
      ],
    }),
  )
  return findPlugin(rt, id)
}

/** Link an account through the cloud's own command line. Tested first; only the choice is saved, never a key. */
async function loginWithIam(io: Io, plugin: Plugin, profile?: string): Promise<string> {
  if (!isProvider(plugin) || !plugin.iam)
    throw new NamewireError('VALIDATION', `${plugin.name} has no IAM sign-in.`, {
      fix: `Run \`namewire login ${plugin.id}\` and paste a key. --iam works with aws, gcp and azure.`,
    })
  await testKey(io, plugin, () => iamCredentials(plugin, { profile }))
  const where = await saveCredentials(
    plugin,
    { iam: 'true', ...(profile && { profile }) },
    { cwd: '' },
  ).catch((cause) => {
    throw new NamewireError(
      'NOT_CONFIGURED',
      'It works, but this machine has no OS keychain to save the choice in.',
      {
        fix: `Set NAMEWIRE_IAM=${plugin.id} in the environment instead.`,
        cause,
      },
    )
  })
  if (!io.json) p.log.success(`${plugin.name} connected through \`${plugin.iam.command}\`. No key is stored.`)
  return where
}

async function testKey(io: Io, plugin: ProviderPlugin, credentials: () => Promise<Credentials>) {
  const s = task(io, `Testing your ${plugin.name} access…`)
  try {
    const domains = await plugin.create(await credentials()).listDomains()
    s.stop(`It works. It can manage ${domains.length} domain${domains.length === 1 ? '' : 's'}.`)
  } catch (e) {
    s.error('That did not work.')
    throw e
  }
}

/** Guided token: deep link → permissions to tick → paste → instant test → keychain. Also used inline by `connect`. */
export async function loginTo(
  rt: Runtime,
  io: Io,
  plugin: Plugin,
  opts: { env?: boolean } = {},
): Promise<string> {
  if (plugin.credentials.length === 0) return 'nowhere (no key needed)'
  if (!io.interactive) {
    const vars = plugin.credentials.filter((f) => !f.optional && f.env).map((f) => f.env)
    throw new NamewireError('NOT_CONFIGURED', `No ${plugin.name} key found.`, {
      fix: `Run \`namewire login ${plugin.id}${isProvider(plugin) && plugin.iam ? ' --iam' : ''}\` in a terminal, or set ${vars.join(' and ')}.`,
    })
  }

  if (isProvider(plugin) && plugin.iam && !opts.env) {
    const how = answer(
      await p.select({
        message: `How should namewire sign in to ${plugin.name}?`,
        options: [
          {
            value: 'iam',
            label: `Use my \`${plugin.iam.command}\` sign-in`,
            hint: 'IAM: SSO, roles, managed identities. No key stored',
          },
          { value: 'key', label: 'Paste a key' },
        ],
      }),
    )
    if (how === 'iam') return loginWithIam(io, plugin)
  }

  const steps = [
    plugin.tokenUrl && `Create a key here (opening it now): ${pc.underline(plugin.tokenUrl)}`,
    plugin.scopes?.length &&
      `Give it only these permissions:\n${plugin.scopes.map((s) => `  ${pc.green('✓')} ${s}`).join('\n')}`,
    plugin.setupHint,
  ].filter(Boolean)
  if (steps.length) p.note(steps.join('\n\n'), `Connect ${plugin.name}`)
  if (plugin.tokenUrl) openUrl(plugin.tokenUrl)

  const creds: Credentials = {}
  for (const field of plugin.credentials) {
    const message = `${field.label}${field.optional ? pc.dim(' (optional, press enter to skip)') : ''}`
    const value = answer(
      field.secret ? await p.password({ message }) : await p.text({ message, defaultValue: '' }),
    )
    if (value.trim()) creds[field.key] = value.trim()
  }

  if (isProvider(plugin)) await testKey(io, plugin, async () => creds)
  // ponytail: target keys are checked on first use; add a cheap per-platform ping if bad keys show up in support.

  const where = await saveCredentials(plugin, creds, { env: opts.env, cwd: rt.cwd })
  p.log.success(`${plugin.name} connected. Key saved in ${where}.`)
  return where
}
