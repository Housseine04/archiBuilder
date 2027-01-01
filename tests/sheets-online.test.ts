import { afterEach, describe, expect, test, vi } from 'vitest'
import { onlineFiles } from '../src/app/sheets/online-files'
import { createClient } from '../src/online/api'
import type { KeptFile } from '../src/online/copies'
import { createFiles } from '../src/online/files'
import type { StoredFile } from '../src/online/types'
import type { Sheet } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { idOf, pictureId } from '../src/sheets/files'
import type { Source } from '../src/sheets/types'
import { put, signedIn, type Browser } from './server-kit'

afterEach(() => { vi.unstubAllGlobals() })

const DAY = 24 * 60 * 60 * 1000
const PIECE = 1024 * 1024
const source: Source = { corners: [[0, 0], [4, 0], [4, 3], [0, 3]], evened: false }
const starting = (size: number, ...bytes: number[]) => { const all = new Uint8Array(size); all.set(bytes); return all }
const pdf = (size = 2000, last = 0) => { const all = starting(size, ...Buffer.from('%PDF-1.7')); all[size - 1] = last; return new File([all], 'plans.pdf', { type: 'application/pdf' }) }
const jpeg = (text: string) => new Blob([starting(20, 0xff, 0xd8, 0xff, 0xe0), text], { type: 'image/jpeg' })
/** Only its first bytes matter to the server. */
const heic = new File([starting(40, 0, 0, 0, 24, ...Buffer.from('ftypheic'))], 'IMG_0001.HEIC', { type: 'image/heic' })

const sheetOf = async (id: string, file: File, page?: number): Promise<Sheet> =>
  ({ id, name: `Feuille ${id}`, shows: { kind: 'unknown' }, size: [4, 3], file: { id: await idOf(file), name: file.name }, source: { ...source, ...(page !== undefined && { page }) } })
const sheets = (...all: Sheet[]) => Object.fromEntries(all.map((sheet) => [sheet.id, sheet]))

/** One device of the architect. Its connection can be cut, and `asked` says what went to the server. */
function device(browser: Browser, project: string, cabinet = new Map<string, Blob>()) {
  const line = { isLost: false, cutAfter: Infinity, stumbles: { piece: 0, times: 0 } }
  const asked: string[] = []
  const waiting = new Set<() => void>()
  const copies = new Map<string, KeptFile>()
  const client = createClient(async (address, { method, body, headers }) => {
    if (line.isLost) throw new TypeError('Load failed')
    asked.push(`${method} ${address}`)
    if (method === 'PUT' && address.endsWith(`/${line.stumbles.piece}`) && line.stumbles.times-- > 0) return new Response('<html>Error</html>', { status: 500 })
    const answer = await browser.send(`${method} ${address}`, body instanceof Blob ? new Uint8Array(await body.arrayBuffer()) : body ?? undefined, Object.fromEntries(new Headers(headers)))
    if (method === 'PUT' && --line.cutAfter === 0) line.isLost = true
    return answer
  })
  const connection = {
    state: { get: () => ({ isLost: line.isLost }), set: () => undefined, subscribe: () => () => undefined }, failed: () => undefined, check: async () => undefined, dispose: () => undefined,
    onBack(listener: () => void) { waiting.add(listener); return () => void waiting.delete(listener) },
  }
  const files = createFiles(client, {
    file: async (_, id) => copies.get(id), keepFile: async (_, id, file) => void copies.set(id, file), forgetFile: async (_, id) => void copies.delete(id),
  }, connection)
  return {
    asked, cabinet, copies, line,
    pieces: () => asked.filter((one) => one.startsWith('PUT')).map((one) => Number(one.split('/').at(-1))),
    back() { line.isLost = false; line.cutAfter = Infinity; for (const listener of [...waiting]) listener() },
    online: (now?: () => number) => onlineFiles(files, project, { get: async (id) => cabinet.get(id) ?? null }, now),
  }
}

async function start() {
  const { iPad } = await signedIn()
  const project = await put(iPad, sampleVilla())
  const stored = async () => (await iPad.ask<{ files: StoredFile[] }>(`GET /api/projects/${project}/files`)).files
  return { iPad, project, stored }
}

describe('a sheet of an online project', () => {
  test('goes on where it was cut, and says how much arrived', async () => {
    const { iPad, project, stored } = await start()
    const here = device(iPad, project)
    const file = pdf(3.5 * PIECE)
    const shares: number[] = []
    here.line.cutAfter = 2
    const sent = here.online().put(await idOf(file), file, { progress: (share) => shares.push(share) })
    await vi.waitFor(() => expect(here.line.isLost).toBe(true))
    here.back()
    await sent
    // 3.5 MB are four pieces of 1 MB.
    expect(here.pieces()).toEqual([0, 1, 2, 3])
    expect(shares).toContain(0.5)
    expect(shares.at(-1)).toBe(1)
    expect(await stored()).toMatchObject([{ id: await idOf(file), name: 'plans.pdf', isComplete: true }])
  })

  test('comes back on another device, and stays readable there without a connection', async () => {
    const { iPad, project } = await start()
    const file = pdf()
    await device(iPad, project).online().put(await idOf(file), file)
    const laptop = device(iPad, project)
    expect(await (await laptop.online().get(await idOf(file)))!.text()).toBe(await file.text())
    laptop.line.isLost = true
    expect(await laptop.online().get(await idOf(file))).not.toBeNull()
    await expect(laptop.online().get(await idOf('something else'))).rejects.toThrow()
    laptop.back()
    expect(await laptop.online().get(await idOf('something else'))).toBeNull()
  })

  test('that is given up leaves nothing on the server, and the same file that other sheets show is not touched', async () => {
    const { iPad, project, stored } = await start()
    const here = device(iPad, project)
    const given = new AbortController()
    const file = pdf(3 * PIECE)
    await expect(here.online().put(await idOf(file), file, { progress: (share) => { if (share > 0) given.abort() }, signal: given.signal })).rejects.toThrow()
    await vi.waitFor(async () => expect(await stored()).toEqual([]))
    await here.online().put(await idOf(file), file)
    const again = device(iPad, project)
    await again.online().put(await idOf(file), file, { signal: AbortSignal.timeout(5000) })
    expect(again.pieces()).toEqual([])
    expect(await stored()).toHaveLength(1)
  }, 20_000)

  test('is sent again piece by piece when the server stumbles, and given up when it does not stop', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const { iPad, project, stored } = await start()
    const here = device(iPad, project)
    const file = pdf(3 * PIECE)
    /** In seconds. */
    let waited = 0
    const ended = async (job: Promise<unknown>) => {
      let isOver = false
      const end = job.then(() => null, (error: Error) => error.message).finally(() => { isOver = true })
      for (waited = 0; !isOver; waited++) await vi.advanceTimersByTimeAsync(1000)
      return end
    }
    here.line.stumbles = { piece: 1, times: 4 }
    expect(await ended(here.online().put(await idOf(file), file))).toBe(null)
    // 2 + 4 + 8 + 16 = 30 s between the five attempts at the second piece.
    expect([here.pieces(), waited >= 30]).toEqual([[0, 1, 1, 1, 1, 1, 2], true])
    expect(await stored()).toMatchObject([{ isComplete: true }])

    const other = pdf(3 * PIECE, 1)
    here.line.stumbles = { piece: 1, times: 5 }
    expect(await ended(here.online().put(await idOf(other), other))).toMatch(/serveur/i)
    vi.useRealTimers()
    await vi.waitFor(async () => expect(await stored()).toHaveLength(1))
  }, 20_000)

  test('whose sending stopped with the page is found again, and goes on where it stopped', async () => {
    const { iPad, project, stored } = await start()
    const here = device(iPad, project)
    const file = pdf(3 * PIECE)
    here.line.cutAfter = 2
    void here.online().put(await idOf(file), file)
    await vi.waitFor(() => expect(here.line.isLost).toBe(true))
    // The app is opened again, on the same device and then on another one that does not have the file.
    here.line.isLost = false
    const later = here.online()
    expect(await device(iPad, project).online().interrupted({})).toEqual([])
    const [found] = await later.interrupted({})
    expect([found?.id, found?.file.name, found?.file.size]).toEqual([await idOf(file), 'plans.pdf', 3 * PIECE])
    // What a sheet of the project shows goes on by itself.
    expect(await later.interrupted(sheets(await sheetOf('a', file)))).toEqual([])
    here.line.cutAfter = Infinity
    await later.put(await idOf(found!.file), found!.file)
    expect(here.pieces()).toEqual([0, 1, 2])
    expect([await later.interrupted({}), (await stored()).map(({ isComplete }) => isComplete)]).toEqual([[], [true]])
  }, 20_000)

  test('is refused with the words of the server', async () => {
    const { iPad, project } = await start()
    const file = new File(['bonjour'], 'note.txt', { type: 'text/plain' })
    await expect(device(iPad, project).online().put(await idOf(file), file)).rejects.toThrow(/PDF/)
  })
})

describe('a project that comes from this device', () => {
  test('sends the originals and the small pictures, and the straight one only for a photo that Safari alone opens', async () => {
    const { iPad, project, stored } = await start()
    const plan = pdf()
    const all = sheets(await sheetOf('a', plan, 1), await sheetOf('b', heic))
    const nameOf = async (file: File, kind: 'straight' | 'small', page?: number) => pictureId(await idOf(file), { ...source, ...(page !== undefined && { page }) }, kind)
    const cabinet = new Map<string, Blob>([
      [await idOf(plan), plan], [await nameOf(plan, 'straight', 1), jpeg('a')], [await nameOf(plan, 'small', 1), jpeg('b')],
      [await idOf(heic), heic], [await nameOf(heic, 'straight'), jpeg('c')], [await nameOf(heic, 'small'), jpeg('d')],
    ])
    const here = device(iPad, project, cabinet)
    await here.online().send(all)
    const names = (await stored()).map(({ name }) => name).sort()
    expect(names).toEqual(['Feuille a (vignette).jpg', 'Feuille b (redressée).jpg', 'Feuille b (vignette).jpg', 'IMG_0001.HEIC', 'plans.pdf'])
    // Asked again, nothing is sent twice.
    const count = here.asked.filter((one) => one.startsWith('PUT')).length
    await here.online().send(all)
    expect(here.asked.filter((one) => one.startsWith('PUT'))).toHaveLength(count)
  })

  test('sends the others when one is refused, and says which one', async () => {
    const { iPad, project, stored } = await start()
    const [bad, good] = [new File(['bonjour'], 'faux.pdf', { type: 'application/pdf' }), pdf()]
    const here = device(iPad, project, new Map<string, Blob>([[await idOf(bad), bad], [await idOf(good), good]]))
    const online = here.online()
    const all = sheets(await sheetOf('a', bad), await sheetOf('b', good))
    await expect(online.send(all)).rejects.toThrow()
    await online.complete(all)
    expect(online.state.get()).toMatchObject({ share: null, refusal: expect.stringContaining('« faux.pdf » : ') })
    expect((await stored()).filter(({ isComplete }) => isComplete).map(({ name }) => name)).toEqual(['plans.pdf'])
  })
})

test('files that no sheet shows are only proposed for removal, once they are a day old', async () => {
  const { iPad, project, stored } = await start()
  const [used, old] = [pdf(2000, 1), pdf(2000, 2)]
  const here = device(iPad, project)
  for (const file of [used, old]) await here.online().put(await idOf(file), file)
  const all = sheets(await sheetOf('a', used))
  const sent = (await stored())[1]!.at
  // Another device may be adding its sheet right now.
  expect(await here.online(() => sent + DAY / 2).unused(all)).toEqual([])
  const later = here.online(() => sent + 2 * DAY)
  const unused = await later.unused(all)
  expect(unused.map(({ id }) => id)).toEqual([await idOf(old)])
  expect(await stored()).toHaveLength(2)
  await later.remove(unused)
  expect((await stored()).map(({ id }) => id)).toEqual([await idOf(used)])
})
