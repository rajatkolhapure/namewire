/** IAM sign-in, against a stand-in cloud command so nothing real is asked for credentials. */
import { mkdtemp } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineProvider } from '@rishicds/namewire-core'
import { fakeDns, memoryProvider } from '@rishicds/namewire-core/testing'
import aws from '@rishicds/namewire-provider-aws'
import azure from '@rishicds/namewire-provider-azure'
import gcp from '@rishicds/namewire-provider-gcp'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createRuntime } from '../src/runtime.ts'
import { iamCredentials, readIam, saveCredentials } from '../src/settings.ts'

const fake = vi.hoisted(() => ({ keychain: new Map<string, string>(), exec: vi.fn() }))
vi.mock('@napi-rs/keyring', () => ({
  Entry: class {
    id: string
    constructor(_service: string, id: string) {
      this.id = id
    }
    getPassword = () => fake.keychain.get(this.id) ?? null
    setPassword = (v: string) => fake.keychain.set(this.id, v)
  },
}))
vi.mock('node:child_process', async (original) => ({
  ...(await original<typeof import('node:child_process')>()),
  exec: (command: string, opts: object, done: (e: unknown, out?: { stdout: string }) => void) => {
    try {
      done(null, { stdout: fake.exec(command, opts) })
    } catch (e) {
      done(e)
    }
  },
}))

const AWS_OUT = '{"Version":1,"AccessKeyId":"ASIA1","SecretAccessKey":"s","SessionToken":"t"}'
let cwd = ''

beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'namewire-iam-'))
  fake.keychain.clear()
  fake.exec.mockReset()
  vi.stubEnv('NAMEWIRE_HOME', cwd)
  for (const p of [aws, gcp, azure]) for (const f of p.credentials) if (f.env) vi.stubEnv(f.env, '')
})
afterEach(() => vi.unstubAllEnvs())

it('reads what each cloud’s command prints', async () => {
  fake.exec.mockReturnValueOnce(AWS_OUT)
  expect(await iamCredentials(aws, { profile: 'work' })).toEqual({
    accessKeyId: 'ASIA1',
    secretAccessKey: 's',
    sessionToken: 't',
  })
  // Run from home, so a project can't plant its own aws.cmd.
  expect(fake.exec).toHaveBeenLastCalledWith(
    'aws configure export-credentials --profile work',
    expect.objectContaining({ cwd: homedir() }),
  )

  const gcloud =
    '{"credential":{"access_token":"g"},"configuration":{"properties":{"core":{"project":"p1"}}}}'
  fake.exec.mockReturnValue(gcloud)
  expect(await iamCredentials(gcp, {})).toEqual({ accessToken: 'g', project: 'p1' })
  vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'p2')
  expect(await iamCredentials(gcp, {})).toEqual({ accessToken: 'g', project: 'p2' })

  fake.exec.mockReturnValue('{"accessToken":"z","subscription":"sub","tenant":"t","tokenType":"Bearer"}')
  expect(await iamCredentials(azure, {})).toEqual({ accessToken: 'z', subscriptionId: 'sub' })
})

it('refuses a profile name that could run something else', async () => {
  for (const profile of ['x; rm -rf /', 'a b', '$(id)', '--debug', 'a&b'])
    await expect(iamCredentials(aws, { profile })).rejects.toMatchObject({ code: 'VALIDATION' })
  expect(fake.exec).not.toHaveBeenCalled()
})

it('says how to sign in when the session has expired', async () => {
  fake.exec.mockImplementation(() => {
    throw Object.assign(new Error('exit 255'), { stderr: '\nThe SSO session has expired.\n' })
  })
  await expect(iamCredentials(aws, {})).rejects.toMatchObject({
    code: 'AUTH_FAILED',
    message: expect.stringContaining('The SSO session has expired.'),
    fix: expect.stringContaining('aws sso login'),
  })
})

it('is opt-in, stores no credential, and gives way to keys in the environment', async () => {
  expect(readIam(aws)).toBeUndefined()
  await saveCredentials(aws, { iam: 'true', profile: 'work' }, { cwd })
  expect(readIam(aws)).toEqual({ profile: 'work' })
  expect(fake.keychain.get('aws')).toBe('{"iam":"true","profile":"work"}')

  vi.stubEnv('AWS_ACCESS_KEY_ID', 'AKIA')
  vi.stubEnv('AWS_SECRET_ACCESS_KEY', 's')
  expect(readIam(aws)).toBeUndefined()
  vi.stubEnv('NAMEWIRE_IAM', 'gcp, aws')
  expect(readIam(aws)).toEqual({})
  expect(readIam(azure)).toBeUndefined()
})

it('asks for credentials on the first call that needs them, once', async () => {
  const zone = memoryProvider({ 'shop.com': [] }, { id: 'aws' })
  const create = vi.fn(() => zone)
  const plugin = defineProvider({ ...aws, create })
  vi.stubEnv('NAMEWIRE_IAM', 'aws')
  fake.exec.mockReturnValue(AWS_OUT)

  const rt = await createRuntime(cwd, { plugins: [plugin], dns: fakeDns(zone) })
  expect(rt.connected.map((p) => p.id)).toEqual(['aws'])
  expect(fake.exec).not.toHaveBeenCalled()

  const records = [{ name: 'app.shop.com', type: 'A' as const, content: '203.0.113.10' }]
  const plan = await rt.kit.plan({ domain: 'app.shop.com', records })
  expect(plan.changes).toHaveLength(1)
  expect(fake.exec).toHaveBeenCalledOnce()
  expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ accessKeyId: 'ASIA1' }))
})
