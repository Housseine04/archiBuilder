import { afterEach, describe, expect, test, vi } from 'vitest'
import { isProject } from '../server/project/whole'
import { openDatabase } from '../src/app/database'
import { blank } from '../src/app/desk'
import type { Kept } from '../src/app/keep'
import { copyOf, readCopy } from '../src/app/projects/file'
import { troubleOf } from '../src/app/projects/trouble'
import type { Project } from '../src/core'
import { withField } from '../src/core/put'
import { warnings } from '../src/core/warnings'
import { sampleVilla } from '../src/samples/villa'
import { add, after, given, refusal, set } from './core-sample'
import { device } from './projects-memory'

/** The first app that was online had no limits, and its projects are numbered 2. */

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const villa = sampleVilla()
const written = (field: Array<string | number>, to: unknown, from: unknown = villa) => withField(from, field, to) as Project
const kept = (project: Project): Kept => ({ ...blank('mine', null, { ...project, id: 'mine' }), version: 2 })
const thick = written(['assemblies', 'facade', 'layers', 0, 'thickness'], given(16))
const shared = after(villa, [add('globals', { id: 'wide', name: 'Baies', unit: 'm', value: given(2) }), set('ground-south-1', ['width'], { global: 'wide' })])

describe('what goes beyond the limits was accepted before them: the project still opens', () => {
  test.each<[string, Project]>([
    ['a layer of 16 m, typed for 16 cm', thick],
    ['a window 120 m wide', written(['elements', 'ground-south-1', 'width'], given(120))],
    ['a level 1 250 m high', written(['levels', 'roof', 'elevation'], given(1250))],
    ['a wall that ends at 1 200 m', written(['elements', 'ground-south', 'path', 'points', 0], [-1200, 0])],
    ['a wall of 301 points', written(['elements', 'ground-south', 'path'], { points: Array.from({ length: 301 }, (_, i) => [i * 0.3, i % 2]) })],
    ['a title block with a text of 1 001 letters', written(['settings', 'titleBlock'], { project: 'a'.repeat(1001), client: '', author: '' })],
    ['a shared value of 0.05 mm', written(['globals', 'wide', 'value'], given(0.00005), shared)],
    ['a shared width of 120 m', written(['globals', 'wide', 'value'], given(120), shared)],
    ['plans at 1:5', written(['settings', 'scales', 'plan'], 5)],
  ])('%s', async (_name, project) => {
    expect(troubleOf(kept(project))).toBeNull()
    expect(isProject(project)).toBe(true)
    expect(readCopy(await copyOf('Essai', { project, views: [] }).text())).toEqual({ project, views: [] })
  })

  test('what was typed in millimetres opens too, up to a hundred times the limit', () => {
    // 200 m in place of 0,20 m, and 12 500 m in place of 12,50 m.
    const layer = written(['assemblies', 'facade', 'layers', 0, 'thickness'], given(200))
    expect(troubleOf(kept(written(['elements', 'ground-south', 'path', 'points', 0], [-12500, 0], layer)))).toBeNull()
  })

  test('what would be made one by one without end is still damage, also behind a shared value', () => {
    const counted = after(villa, [add('globals', { id: 'steps', name: 'Marches', unit: 'count', value: given(17) }), set('ground-stair', ['risers'], { global: 'steps' })])
    const risers = (count: number) => troubleOf(kept(written(['globals', 'steps', 'value'], given(count), counted)))
    expect([17, 501, 50_000_000].map(risers)).toEqual([null, null, 'damaged'])
  })

  test('what makes no sense is still damage', () => {
    for (const width of [-1, 0, Infinity]) expect(troubleOf(kept(written(['elements', 'ground-south-1', 'width'], given(width))))).toBe('damaged')
  })
})

describe('a wall of 16 m in an open project', () => {
  const layer = (index: number, thickness: number) => set('facade', ['layers', index, 'thickness'], given(thickness), 'assemblies')

  test('is said to the architect, with the place to correct it', () => {
    expect(warnings(thick).map(({ text }) => text)).toEqual(['La composition « Mur de façade » dépasse les limites (épaisseur) : il faut 10 m au plus.'])
    expect(warnings(after(thick, [layer(0, 0.16)]))).toEqual([])
  })

  test('does not stop the other changes, and can only come back', () => {
    expect(refusal(thick, [layer(1, 0.2)])).toBe('accepted')
    expect(refusal(thick, [set('facade', ['name'], 'Façade sud', 'assemblies')])).toBe('accepted')
    expect(refusal(thick, [layer(0, 12)])).toBe('accepted')
    expect(refusal(thick, [layer(0, 17)])).toBe('Épaisseur : il faut 10 m au plus.')
    expect(refusal(thick, [layer(1, 12)])).toBe('Épaisseur : il faut 10 m au plus.')
  })

  test('the same holds for a wall far away, which can be moved towards the others', () => {
    const far = written(['elements', 'ground-south', 'path', 'points'], [[1200, 0], [1210, 0]])
    expect(refusal(far, [{ do: 'move', ids: ['ground-south'], by: [-10, 0] }])).toBe('accepted')
    expect(refusal(far, [{ do: 'move', ids: ['ground-south'], by: [10, 0] }])).toContain('il faut des coordonnées entre')
  })

  test('and for a shared value: its name can change, and nothing new can follow it', () => {
    const wide = written(['globals', 'wide', 'value'], given(120), shared)
    expect(refusal(wide, [set('wide', ['name'], 'Baies du séjour', 'globals')])).toBe('accepted')
    expect(refusal(wide, [set('ground-south-1', ['name'], 'Baie')])).toBe('accepted')
    expect(refusal(wide, [set('ground-south-2', ['width'], { global: 'wide' })])).toContain('« Baies » ne convient pas')
    const named = after(wide, [set('ground-south-1', ['name'], 'Baie')])
    expect(warnings(named).map(({ text }) => text)).toContain('La fenêtre « Baie » dépasse les limites (largeur) : il faut 100 m au plus.')
  })
})

/** A footing of 4 m by 2 m. The panel never let a hole out of it, the core did. */
describe('a hole that leaves its footing', () => {
  const box = (left: number, low: number, right: number, high: number) => ({ points: [[left, low], [right, low], [right, high], [left, high]] })
  const based = after(villa, [add('elements', { id: 'strip', type: 'footing', storey: 'ground', name: 'Semelle', outline: box(20, 0, 24, 2), top: { level: 'ground' }, depth: given(0.5) })])
  const holes = (...all: object[]) => set('strip', ['holes'], all)
  const REFUSED = 'Trémies : un vide sort du contour de la fondation.'

  test('cannot be written any more: outside, across an edge, or around the whole footing', () => {
    expect(refusal(based, [holes(box(30, 0, 31, 1))])).toBe(REFUSED)
    expect(refusal(based, [holes(box(23, 0.5, 25, 1.5))])).toBe(REFUSED)
    expect(refusal(based, [holes(box(19, -1, 25, 3))])).toBe(REFUSED)
    // Across a corner of a footing that is not convex, with every corner of the hole inside.
    const angled = after(based, [set('strip', ['outline'], { points: [[20, 0], [24, 0], [24, 1], [21, 1], [21, 4], [20, 4]] })])
    expect(refusal(angled, [holes({ points: [[20.2, 3.8], [23.8, 0.2], [23.8, 0.8], [20.8, 3.8]] })])).toBe(REFUSED)
    expect(refusal(based, [add('elements', { ...based.elements.strip, id: 'other', holes: [box(30, 0, 31, 1)] })])).toBe(REFUSED)
  })

  test('inside, up to the edge, it is written as before', () => {
    expect(refusal(based, [holes(box(20.5, 0.5, 23.5, 1.5))])).toBe('accepted')
    expect(refusal(based, [holes(box(20, 0.5, 21, 1.5), box(22, 0.5, 23, 1.5))])).toBe('accepted')
  })

  test('an older project that holds one opens, says so, and lets everything else change', () => {
    const old = written(['elements', 'strip', 'holes'], [box(23, 0.5, 25, 1.5)], based)
    expect(isProject(old)).toBe(true)
    expect(troubleOf(kept(old))).toBeNull()
    expect(warnings(old).map(({ text }) => text)).toEqual(['La fondation « Semelle » dépasse les limites (trémies) : un vide sort du contour de la fondation.'])
    expect(refusal(old, [set('strip', ['depth'], given(0.8))])).toBe('accepted')
    expect(refusal(old, [set('strip', ['name'], 'Semelle filante')])).toBe('accepted')
    expect(warnings(after(old, [holes(box(22, 0.5, 23, 1.5))]))).toEqual([])
  })
})

test('a project of this app has another number than those of the first one, which then says that it is too recent', async () => {
  expect(blank('mine', null, villa).version).toBeGreaterThan(2)
  expect(JSON.parse(await copyOf('Essai', { project: villa, views: [] }).text()).version).toBeGreaterThan(2)
})

test('a project deleted with the older app is erased after 30 days as well', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-02-01T10:00:00Z'))
  const removed = (id: string, day: string): Kept => ({ ...kept(villa), id, removed: Date.parse(day) })
  // 1 January + 30 days = 31 January, and 5 January + 30 days = 4 February.
  const { tab } = device([removed('old', '2027-01-01'), removed('recent', '2027-01-05')])
  // One opening alone could have a wrong clock: the next one erases.
  await tab()
  expect([...(await tab()).state.get().all.keys()]).toEqual(['recent'])
})

/** As much of the storage of a browser as is needed to open it: its number, its tables, and what it refuses. */
function browser(version: number, tables: Record<string, object[]>) {
  const request = (result: unknown) => {
    const made = { result } as unknown as IDBRequest & { onsuccess?(): void }
    queueMicrotask(() => made.onsuccess?.())
    return made
  }
  const database = {
    objectStoreNames: { contains: (name: string) => Object.hasOwn(tables, name) },
    createObjectStore(name: string) {
      if (Object.hasOwn(tables, name)) throw new DOMException(`${name} is already there`, 'ConstraintError')
      tables[name] = []
    },
    transaction(name: string) {
      const transaction = { objectStore: () => ({ getAll: () => request(tables[name]) }), commit() {}, oncomplete() {} }
      queueMicrotask(() => queueMicrotask(() => transaction.oncomplete()))
      return transaction
    },
  }
  const asked: number[] = []
  const open = (_name: string, wanted: number) => {
    asked.push(wanted)
    const opening = { result: database, transaction: null, error: null as unknown } as unknown as IDBOpenDBRequest
    queueMicrotask(() => {
      if (wanted < version) return opening.onerror?.(new Event('error'))
      if (wanted > version) opening.onupgradeneeded?.(new Event('upgradeneeded') as IDBVersionChangeEvent)
      version = wanted
      opening.onsuccess?.(new Event('success'))
    })
    return opening
  }
  return { asked, open }
}

test('the storage of a device that the first app used opens with its projects, and that app can still open it', async () => {
  const project = kept(thick)
  const storage = browser(2, { kept: [project], library: [] })
  vi.stubGlobal('indexedDB', { open: storage.open })
  expect(await openDatabase(() => undefined).all('kept')).toEqual([project])
  // With a higher number, the first app would read nothing and show an empty list.
  expect(storage.asked).toEqual([2])
})
