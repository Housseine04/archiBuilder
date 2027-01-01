import { expect, test } from 'vitest'
import { deviceFiles, filesOf, idOf, pictureId, sweep, type Cabinet } from '../src/sheets/files'
import type { Source } from '../src/sheets/types'

/** A cabinet in memory, which takes its time. */
function createCabinet() {
  const files = new Map<string, Blob>()
  const unused = new Map<string, number>()
  const later = <T>(work: () => T) => new Promise<T>((resolve) => setTimeout(() => resolve(work()), 1))
  const cabinet: Cabinet = {
    get: (id) => later(() => files.get(id) ?? null),
    put: (id, file) => later(() => { if (!files.has(id)) files.set(id, file) }),
    remove: (id) => later(() => { files.delete(id); unused.delete(id) }),
    ids: () => later(() => [...files.keys()]),
    unusedSince: (id) => later(() => unused.get(id) ?? null),
    noteUnused: (id, since) => later(() => { if (since === null) unused.delete(id); else unused.set(id, since) }),
  }
  return { cabinet, files }
}

const DAY = 24 * 60 * 60 * 1000
const source: Source = { page: 1, corners: [[0, 0], [4, 0], [4, 3], [0, 3]], evened: false }

test('a file is named after its content, whatever it is called', async () => {
  const [one, same, other] = await Promise.all([new File(['plan'], 'a.pdf'), new File(['plan'], 'b.pdf'), new File(['plans'], 'a.pdf')].map(idOf))
  expect(one).toBe(same)
  expect(one).not.toBe(other)
  // The server only takes names like those of crypto.randomUUID().
  expect(one).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
})

test('other corners, another page or another light make another picture, and the small one is not the large one', async () => {
  const { corners: [a, b, c, d] } = source
  const all = await Promise.all([
    pictureId('f', source, 'straight'), pictureId('f', source, 'small'), pictureId('g', source, 'straight'), pictureId('f', { ...source, page: 2 }, 'straight'),
    pictureId('f', { ...source, evened: true }, 'straight'), pictureId('f', { ...source, corners: [d, a, b, c] }, 'straight'),
  ])
  expect(new Set(all).size).toBe(6)
  expect(await pictureId('f', { ...source, corners: [a, b, c, d] }, 'straight')).toBe(all[0])
})

test('the pages of a PDF need one original, and each its two pictures', async () => {
  const file = { id: 'f', name: 'plans.pdf' }
  const sheet = (id: string, page: number) => ({ id, name: id, shows: { kind: 'unknown' } as const, file, source: { ...source, page } })
  const needed = await filesOf({ a: sheet('a', 1), b: sheet('b', 2), named: { id: 'named', name: 'Without a picture', shows: { kind: 'unknown' } } })
  // 1 original, and 2 pages × 2 pictures.
  expect(new Set(needed).size).toBe(5)
  expect(needed).toContain('f')
})

test('what no project needs stays 30 days, so that a sheet that comes back finds its picture', async () => {
  const { cabinet, files } = createCabinet()
  const device = deviceFiles(cabinet)
  await device.put('kept', new File(['a'], 'a.pdf'))
  await device.put('gone', new File(['b'], 'b.pdf'))
  await device.put('back', new File(['c'], 'c.pdf'))
  await sweep(cabinet, new Set(['kept']), 0)
  expect([...files.keys()]).toEqual(['kept', 'gone', 'back'])
  // « Annuler » on the tenth day.
  await sweep(cabinet, new Set(['kept', 'back']), 10 * DAY)
  // Its 30 days begin again on the twentieth one.
  await sweep(cabinet, new Set(['kept']), 20 * DAY)
  await sweep(cabinet, new Set(['kept']), 31 * DAY)
  expect([...files.keys()]).toEqual(['kept', 'back'])
  await sweep(cabinet, new Set(['kept']), 51 * DAY)
  expect([...files.keys()]).toEqual(['kept'])
})
