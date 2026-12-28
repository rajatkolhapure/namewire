/**
 * Composition root: the only place that knows which concrete plugins, stores and
 * resolvers exist. Commands (and the MCP server) get a ready Kit from here.
 */
import { join } from 'node:path'
import {
  createKit,
  type DnsLookup,
  type Plugin,
  type Provider,
  type ProviderPlugin,
  type Target,
  type TargetPlugin,
} from '@rishicds/namewire-core'
import { fileStore, nodeDns } from '@rishicds/namewire-core/node'
import aws from '@rishicds/namewire-provider-aws'
import azure from '@rishicds/namewire-provider-azure'
import cloudflare from '@rishicds/namewire-provider-cloudflare'
import gcp from '@rishicds/namewire-provider-gcp'
import godaddy from '@rishicds/namewire-provider-godaddy'
import hostinger from '@rishicds/namewire-provider-hostinger'
import namecheap from '@rishicds/namewire-provider-namecheap'
import namify from '@rishicds/namewire-provider-namify'
import porkbun from '@rishicds/namewire-provider-porkbun'
import spaceship from '@rishicds/namewire-provider-spaceship'
import fly from '@rishicds/namewire-target-fly'
import netlify from '@rishicds/namewire-target-netlify'
import railway from '@rishicds/namewire-target-railway'
import render from '@rishicds/namewire-target-render'
import server from '@rishicds/namewire-target-server'
import vercel from '@rishicds/namewire-target-vercel'
import {
  type IamChoice,
  iamCredentials,
  loadProjectEnv,
  readCredentials,
  readIam,
  readProjectConfig,
} from './settings.ts'

export const BUILTIN_PLUGINS: readonly Plugin[] = [
  cloudflare,
  porkbun,
  spaceship,
  godaddy,
  namecheap,
  hostinger,
  namify,
  aws,
  gcp,
  azure,
  vercel,
  netlify,
  fly,
  render,
  railway,
  server,
]

/** Built-ins plus any community plugins listed in `domains.config.ts`. */
export async function loadPlugins(cwd: string): Promise<Plugin[]> {
  const { plugins = [] } = await readProjectConfig(cwd)
  const extra = await Promise.all(
    plugins.map(async (name) => ((await import(name)) as { default: Plugin }).default),
  )
  return [...BUILTIN_PLUGINS, ...extra]
}

export const isProvider = (p: Plugin): p is ProviderPlugin => p.kind === 'provider'
export const isTarget = (p: Plugin): p is TargetPlugin => p.kind === 'target'

/**
 * A provider that signs in through the cloud's command line on its first call, so commands that
 * never touch it stay fast and an expired sign-in only fails the calls that need it.
 */
function iamProvider(plugin: ProviderPlugin, choice: IamChoice): Provider {
  let real: Promise<Provider> | undefined
  const connect = () => {
    real ??= iamCredentials(plugin, choice).then(plugin.create)
    return real
  }
  // Built with placeholders only for its ID, capabilities and which optional methods it has: creating does no I/O.
  const shape = plugin.create(Object.fromEntries(plugin.credentials.map((f) => [f.key, 'iam'])))
  return Object.fromEntries(
    Object.entries(shape).map(([key, value]) => [
      key,
      typeof value === 'function'
        ? async (...args: unknown[]) => {
            const provider = (await connect()) as unknown as Record<string, (...a: unknown[]) => unknown>
            return provider[key]?.(...args)
          }
        : value,
    ]),
  ) as unknown as Provider
}

/** `plugins` and `dns` default to the real ones; tests pass fakes so nothing touches the network. */
export async function createRuntime(cwd = process.cwd(), opts: { plugins?: Plugin[]; dns?: DnsLookup } = {}) {
  loadProjectEnv(cwd)
  const plugins = opts.plugins ?? (await loadPlugins(cwd))
  const providers: Provider[] = []
  const targets: Record<string, Target> = {}
  for (const plugin of plugins) {
    const iam = readIam(plugin)
    if (iam && isProvider(plugin)) {
      providers.push(iamProvider(plugin, iam))
      continue
    }
    const creds = readCredentials(plugin)
    if (!creds) continue
    if (isProvider(plugin)) providers.push(plugin.create(creds))
    else targets[plugin.id] = plugin.create(creds)
  }
  const kit = createKit({
    providers,
    targets,
    store: fileStore({ lockPath: join(cwd, 'namewire.lock') }),
    dns: opts.dns ?? nodeDns(),
  })
  return {
    kit,
    cwd,
    plugins,
    pluginById: (id: string) => plugins.find((p) => p.id === id),
    /** Plugins the user has credentials for. */
    connected: plugins.filter((p) => providers.some((x) => x.id === p.id) || p.id in targets),
  }
}

export type Runtime = Awaited<ReturnType<typeof createRuntime>>
