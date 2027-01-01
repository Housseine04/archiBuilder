import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createDesk, blank, contentOf, type Desk } from '../src/app/desk'
import { migrated, VERSION, type FirstKept, type Kept, type SavedView } from '../src/app/keep'
import { add } from '../src/app/projects/actions'
import { troubleOf } from '../src/app/projects/trouble'
import type { Shelf } from '../src/app/shelf'
import { known } from '../src/core/values'
import { createSession, type Command, type Project } from '../src/project'
import { incompleteVilla, sampleVilla } from '../src/samples/villa'
import { device, settled } from './projects-memory'

// The volumes are made by a worker, which is of no use here.
beforeEach(() => vi.stubGlobal('Worker', class { addEventListener() {} postMessage() {} terminate() {} }))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const height = (value: number): Command[] => [{ do: 'set', in: 'globals', id: 'door-height', field: ['value'], to: { status: 'confirmed', value, origin: { kind: 'architect' } } }]
const doorsOf = (project: Project) => known(project.globals['door-height']!.value)
const open = (shelf: Shelf, id: string, example: Kept['example'] = null): Desk => createDesk(shelf, shelf.state.get().all.get(id) ?? blank(id, example, null))
const doors = (desk: Desk) => doorsOf(desk.state.get().project)

const view: SavedView = {
  id: 'v1', name: 'Matin dans le séjour', camera: { position: [12, -9, 6], target: [5, 4, 1.5], field: 40 },
  display: { furniture: true, labels: false, storey: 'rdc', apart: 1.5, cut: { kind: 'vertical', angle: 30, offset: -1.2 }, sun: { date: new Date('2027-03-21T08:30:00Z') } },
}

/** The villa with two changes, as version 1 of the app kept it. */
function changedVilla(): Project {
  const session = createSession(sampleVilla())
  for (const commands of [height(2.25), [{ do: 'rename', name: 'Villa essayée' } satisfies Command]]) expect(session.run(commands, { author: 'architect', label: '' }).ok).toBe(true)
  return session.project
}

test('what version 1 kept loses nothing: the changes, the saved views, and the example that was open', async () => {
  const first: FirstKept[] = [
    { example: 'incomplete', project: null, views: [view], at: 1000 },
    { example: 'villa', project: changedVilla(), views: [view, { ...view, id: 'v2', name: 'Dessus' }], at: 2000 },
  ]
  const shelf = await device(first.map(migrated)).tab()
  const [incomplete, villa] = ['incomplete', 'villa'].map((id) => shelf.state.get().all.get(id)!) as [Kept, Kept]
  expect([troubleOf(incomplete), troubleOf(villa)]).toEqual([null, null])
  expect(contentOf(villa)).toEqual(first[1]!.project)
  expect(villa.views).toEqual(first[1]!.views)
  expect(contentOf(incomplete)).toEqual(incompleteVilla())
  expect(incomplete.views).toEqual([view])
  // The villa was used last, so it opens first.
  expect(villa.opened).toBeGreaterThan(incomplete.opened)
  expect(shelf.state.get().all.size).toBe(2)
})

test('each change is kept and found again, without the steps to undo', async () => {
  const { tab } = device()
  const desk = open(await tab(), 'villa', 'villa')
  expect(doors(desk)).toBe(2.1)
  desk.run('Hauteur', height(2.25))
  desk.run('Hauteur', height(2.3))
  desk.undo()
  desk.saveViews([view])
  await settled()

  const again = open(await tab(), 'villa', 'villa')
  expect(doors(again)).toBe(2.25)
  expect(again.state.get()).toMatchObject({ views: [view], canUndo: false, canRedo: false })
})

test('a project that is only looked at is not changed', async () => {
  const { kept, tab } = device()
  open(await tab(), 'villa', 'villa')
  await settled()
  expect(kept.get('villa')).toMatchObject({ project: null, changed: 0, uncopied: 0 })
  expect(kept.get('villa')!.opened).toBeGreaterThan(0)
})

test('projects are kept apart from each other and from the examples', async () => {
  const { tab } = device()
  const shelf = await tab()
  const [one, two] = [add(shelf, { ...sampleVilla(), name: 'Maison des Tilleuls' }), add(shelf, { ...sampleVilla(), name: 'Atelier du Verger' })]
  open(shelf, one).run('Hauteur', height(2.4))
  await settled()
  const next = await tab()
  expect([one, two].map((id) => doorsOf(contentOf(next.state.get().all.get(id)!)))).toEqual([2.4, 2.1])
  expect(doors(open(next, 'villa', 'villa'))).toBe(2.1)
})

test('two tabs follow each other', async () => {
  const { tab } = device()
  const [here, there] = [open(await tab(), 'villa', 'villa'), open(await tab(), 'villa', 'villa')]
  await settled()
  here.run('Hauteur', height(2.25))
  await settled()
  expect(doors(there)).toBe(2.25)
  there.run('Hauteur', height(2.3))
  await settled()
  expect(doors(here)).toBe(2.3)
})

test('a tab that heard nothing of a change says so, and does not write over it', async () => {
  const { kept, tab } = device()
  const [here, deafShelf] = [open(await tab(), 'villa', 'villa'), await tab({ isDeaf: true })]
  const deaf = open(deafShelf, 'villa', 'villa')
  await settled()
  here.run('Hauteur', height(2.25))
  await settled()
  expect(doors(deaf)).toBe(2.1)

  deaf.run('Nom', [{ do: 'rename', name: 'Autre nom' }])
  deaf.run('Nom', [{ do: 'rename', name: 'Encore un autre' }])
  await settled()
  expect(deafShelf.state.get().keeping).toBe('overtaken')
  expect(doors(deaf)).toBe(2.25)
  expect(deaf.state.get().project.name).toBe(sampleVilla().name)
  expect(kept.get('villa')!.project).toEqual(here.state.get().project)
  // The other one still has its own steps to undo.
  expect(here.state.get().canUndo).toBe(true)

  deaf.run('Nom', [{ do: 'rename', name: 'Autre nom' }])
  await settled()
  expect(deafShelf.state.get().keeping).toBe('kept')
  expect([here, deaf].map((desk) => [desk.state.get().project.name, doors(desk)])).toEqual([['Autre nom', 2.25], ['Autre nom', 2.25]])
})

test('opening a project in another tab is not a change', async () => {
  const { tab } = device()
  const shelf = await tab({ isDeaf: true })
  const here = open(shelf, 'villa', 'villa')
  await settled()
  open(await tab(), 'villa', 'villa')
  await settled()
  here.run('Hauteur', height(2.25))
  await settled()
  expect(shelf.state.get().keeping).toBe('kept')
  expect(doors(here)).toBe(2.25)
})

test('what could not be read is never written over', async () => {
  const { kept, state, tab } = device([{ ...blank('mine', null, changedVilla()), revision: 3 }])
  state.isRefusing = true
  const shelf = await tab()
  state.isRefusing = false
  expect(shelf.isRead).toBe(false)
  open(shelf, 'villa', 'villa').run('Hauteur', height(2.3))
  await settled()
  expect(shelf.state.get().keeping).toBe('refused')
  expect([...kept.keys()]).toEqual(['mine'])
  expect(doorsOf(kept.get('mine')!.project!)).toBe(2.25)
})

test('a change that the device refuses is announced, and kept with the next one', async () => {
  const { kept, state, tab } = device()
  const shelf = await tab()
  const [one, two] = [add(shelf, { ...sampleVilla(), name: 'Maison des Tilleuls' }), add(shelf, { ...sampleVilla(), name: 'Atelier du Verger' })]
  await settled()
  state.isRefusing = true
  open(shelf, one).run('Hauteur', height(2.4))
  await settled()
  expect(shelf.state.get().keeping).toBe('refused')
  state.isRefusing = false
  open(shelf, two)
  await settled()
  expect(shelf.state.get().keeping).toBe('kept')
  expect(doorsOf(kept.get(one)!.project!)).toBe(2.4)
})

test('before an update, every change is written, or the update waits', async () => {
  const { kept, state, tab } = device()
  const shelf = await tab()
  const id = add(shelf, { ...sampleVilla(), name: 'Maison des Tilleuls' })
  const desk = open(shelf, id)
  desk.run('Hauteur', height(2.3))
  await shelf.settle()
  expect(doorsOf(kept.get(id)!.project!)).toBe(2.3)

  state.isRefusing = true
  desk.run('Hauteur', height(2.4))
  await expect(shelf.settle()).rejects.toThrow()
  state.isRefusing = false
  await shelf.settle()
  expect(doorsOf(kept.get(id)!.project!)).toBe(2.4)
})

test('a project kept by a newer version of the app stays as it is', async () => {
  const newer = { ...blank('mine', null, sampleVilla()), version: VERSION + 1, revision: 5 }
  const { kept, tab } = device([newer])
  const shelf = await tab()
  expect(troubleOf(shelf.state.get().all.get('mine')!)).toBe('newer')
  shelf.put({ ...newer, removed: Date.now() })
  await settled()
  expect(kept.get('mine')).toEqual(newer)
  expect(shelf.state.get().all.get('mine')).toEqual(newer)
})

test('a deleted project can be taken back for 30 days, then it is erased', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-01-01T10:00:00Z'))
  const { kept, tab } = device()
  const shelf = await tab()
  const ids = ['Maison des Tilleuls', 'Atelier du Verger'].map((name) => add(shelf, { ...sampleVilla(), name }))
  for (const id of ids) shelf.put({ ...shelf.state.get().all.get(id)!, removed: Date.now() })
  await settled()

  vi.setSystemTime(new Date('2027-01-30T10:00:00Z'))
  const later = await tab()
  later.put({ ...later.state.get().all.get(ids[0]!)!, removed: null })
  await settled()

  // 1 January + 30 days = 31 January at the same hour.
  vi.setSystemTime(new Date('2027-01-31T10:00:01Z'))
  await tab()
  expect([...(await tab()).state.get().all.keys()]).toEqual([ids[0]])
  await settled()
  expect([...kept.keys()]).toEqual([ids[0]])
})

test('a clock that is 40 days ahead for one opening erases nothing', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-01-01T10:00:00Z'))
  const { kept, tab } = device()
  const shelf = await tab()
  const id = add(shelf, { ...sampleVilla(), name: 'Maison des Tilleuls' })
  shelf.put({ ...shelf.state.get().all.get(id)!, removed: Date.now() })
  await settled()
  for (const day of ['2027-02-10', '2027-01-02', '2027-01-30']) {
    vi.setSystemTime(new Date(`${day}T10:00:00Z`))
    expect([day, (await tab()).state.get().all.has(id)]).toEqual([day, true])
    await settled()
    expect([day, kept.has(id)]).toEqual([day, true])
  }
})

test('an example goes back to its first state, in every tab', async () => {
  const { kept, tab } = device()
  const [here, there] = [open(await tab(), 'villa', 'villa'), open(await tab(), 'villa', 'villa')]
  here.run('Hauteur', height(2.25))
  here.saveViews([view])
  await settled()
  here.reset()
  await settled()
  for (const desk of [here, there]) expect(desk.state.get()).toMatchObject({ project: sampleVilla(), views: [], canUndo: false })
  expect(kept.get('villa')).toMatchObject({ project: null, changed: 0 })
})

test('a finish kept for every project is there in the next one and in the other tabs, until it is forgotten', async () => {
  const { tab } = device()
  const [here, there] = [await tab(), await tab()]
  const mine = { id: 'm1', name: 'Brique du Verger', kind: 'finish', finish: { pattern: 'brick', colour: '#8a4b38' } } as const
  here.keepMine({ ...mine, name: 'Brique' })
  here.keepMine(mine)
  await settled()
  expect([there.state.get().library, (await tab()).state.get().library]).toEqual([[mine], [mine]])
  there.forgetMine('m1')
  await settled()
  expect(here.state.get().library).toEqual([])
})
