import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { askForStar } from '../src/flow.ts'
import { banner, starSettled } from '../src/ui.ts'

const mocks = vi.hoisted(() => ({ select: vi.fn(), spawn: vi.fn() }))
vi.mock('@clack/prompts', async (original) => ({
  ...(await original<typeof import('@clack/prompts')>()),
  select: mocks.select,
  isCancel: (v: unknown) => typeof v === 'symbol',
}))
vi.mock('node:child_process', async (original) => ({
  ...(await original<typeof import('node:child_process')>()),
  spawn: mocks.spawn,
}))

const human = { json: false, yes: false, interactive: true }
let home = ''

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'namewire-star-'))
  vi.stubEnv('NAMEWIRE_HOME', home)
  vi.stubEnv('NAMEWIRE_NO_PROMO', '')
  vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  mocks.select.mockReset()
  mocks.spawn.mockReset().mockReturnValue({ on: () => ({ unref: () => {} }) })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

it.each([
  ['open', 1],
  ['done', 0],
  ['never', 0],
])('"%s" is final: remembered, and only "open" opens the page', async (choice, opened) => {
  await writeFile(join(home, 'config.json'), '{"base":"shop.com"}')
  mocks.select.mockResolvedValue(choice)
  expect(banner('1.0.0', false)).toContain('Star namewire')
  await askForStar(human)
  await askForStar(human)
  expect(mocks.select).toHaveBeenCalledOnce()
  expect(mocks.spawn).toHaveBeenCalledTimes(opened)
  expect(JSON.parse(await readFile(join(home, 'config.json'), 'utf8'))).toEqual({
    base: 'shop.com',
    starAnswered: true,
  })
  expect(banner('1.0.0', false)).not.toContain('Star namewire')
})

it('Ctrl+C skips it without failing the command, and it may come back', async () => {
  mocks.select.mockResolvedValue(Symbol('cancel'))
  await askForStar(human)
  expect(starSettled()).toBe(false)
})

it('never asks a script, or with NAMEWIRE_NO_PROMO', async () => {
  await askForStar({ ...human, interactive: false })
  vi.stubEnv('NAMEWIRE_NO_PROMO', '1')
  await askForStar(human)
  expect(mocks.select).not.toHaveBeenCalled()
})
