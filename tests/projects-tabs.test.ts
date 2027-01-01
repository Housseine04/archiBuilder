import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { blank, createDesk, type Desk } from '../src/app/desk'
import { keepingText, unkeptOf } from '../src/app/keeping'
import { add, needsCopy, remove, rename, saveCopy, takeBack, uncopiedText } from '../src/app/projects/actions'
import type { Shelf } from '../src/app/shelf'
import type { Command } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { device, settled } from './projects-memory'

// The volumes are made by a worker, which is of no use here.
beforeEach(() => vi.stubGlobal('Worker', class { addEventListener() {} postMessage() {} terminate() {} }))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const open = (shelf: Shelf, id: string): Desk => createDesk(shelf, shelf.state.get().all.get(id) ?? blank(id, null, null))
const keptOf = (shelf: Shelf, id: string) => shelf.state.get().all.get(id)!
const tree = (id: string): Command[] => [{ do: 'add', to: 'levels', entry: { id, name: id, elevation: { status: 'unknown' } } }]
const drawn = (project: { levels: object } | null) => Object.keys(project!.levels).filter((id) => id.startsWith('drawn'))

/** A device that is full: nothing goes in, and what is there can still be read. */
async function full() {
  const made = device()
  const shelf = await made.tab()
  const id = add(shelf, { ...sampleVilla(), name: 'Maison des Tilleuls' })
  await settled()
  made.state.isRefusing = true
  return { ...made, shelf, id }
}

/** The files that the architect gets, without a browser. */
function files(): string[] {
  const names: string[] = []
  vi.stubGlobal('navigator', { maxTouchPoints: 0 })
  vi.stubGlobal('document', { createElement: () => ({ click() { names.push((this as unknown as { download: string }).download) } }) })
  return names
}

test('a name given in a list that is behind loses nothing of what was drawn in another tab', async () => {
  const { kept, tab } = device()
  const [list, other] = [await tab({ isDeaf: true }), await tab()]
  const id = add(list, { ...sampleVilla(), name: 'Maison des Tilleuls' })
  await settled()
  // The window « Renommer » opens here, and holds the project as it is now.
  const asked = keptOf(list, id)
  const desk = open(await tab(), id)
  for (const one of ['drawn-1', 'drawn-2', 'drawn-3']) expect(desk.run('Niveau', tree(one))).toBeNull()
  await settled()

  expect(rename(list, null, asked, 'Maison du Verger')).toBeNull()
  await settled()
  expect(kept.get(id)!.project!.name).toBe('Maison du Verger')
  expect(drawn(kept.get(id)!.project)).toEqual(['drawn-1', 'drawn-2', 'drawn-3'])
  // Everyone sees the same: the tab that draws, the list, and a tab that heard of it.
  expect([desk.state.get().project.name, drawn(desk.state.get().project).length]).toEqual(['Maison du Verger', 3])
  expect(drawn(keptOf(list, id).project)).toHaveLength(3)
  expect(keptOf(other, id).project!.name).toBe('Maison du Verger')
})

test('a project deleted from a list that is behind comes back with everything that was drawn', async () => {
  const { kept, tab } = device()
  const list = await tab({ isDeaf: true })
  const id = add(list, { ...sampleVilla(), name: 'Maison des Tilleuls' })
  await settled()
  const asked = keptOf(list, id)
  open(await tab(), id).run('Niveau', tree('drawn-1'))
  await settled()
  remove(list, asked)
  await settled()
  expect(kept.get(id)!.removed).not.toBeNull()
  takeBack(list, keptOf(list, id))
  await settled()
  expect(kept.get(id)!.removed).toBeNull()
  expect(drawn(kept.get(id)!.project)).toEqual(['drawn-1'])
})

test('a copy saved in one tab leaves the steps of the other, and counts what was drawn since', async () => {
  const { kept, tab } = device()
  const [here, there] = [await tab(), await tab()]
  const id = add(here, { ...sampleVilla(), name: 'Maison des Tilleuls' })
  await settled()
  const desk = open(here, id)
  for (const one of ['drawn-1', 'drawn-2']) desk.run('Niveau', tree(one))
  await settled()
  const names = files()
  const copied = saveCopy(there, keptOf(there, id))
  // One more change while the file is being made: 3 in all, of which 2 are in the file.
  desk.run('Niveau', tree('drawn-3'))
  await copied
  await settled()
  expect(names).toHaveLength(1)
  expect(desk.state.get().canUndo).toBe(true)
  expect(kept.get(id)!.uncopied).toBe(1)
  desk.undo()
  await settled()
  expect(here.state.get().keeping).toBe('kept')
  expect(drawn(kept.get(id)!.project)).toEqual(['drawn-1', 'drawn-2'])
})

test('a look at another project forgets no step, a change made elsewhere does', async () => {
  const { tab } = device()
  const shelf = await tab()
  const [one, two] = ['Maison des Tilleuls', 'Atelier du Verger'].map((name) => add(shelf, { ...sampleVilla(), name })) as [string, string]
  const first = open(shelf, one)
  first.run('Niveau', tree('drawn-1'))
  first.run('Niveau', tree('drawn-2'))
  first.undo()
  first.dispose()
  open(shelf, two).dispose()

  const again = open(shelf, one)
  expect(again.state.get()).toMatchObject({ canUndo: true, canRedo: true })
  again.redo()
  expect(drawn(again.state.get().project)).toEqual(['drawn-1', 'drawn-2'])
  again.undo()
  again.undo()
  expect(drawn(again.state.get().project)).toEqual([])
  again.dispose()
  await settled()

  open(await tab(), one).run('Niveau', tree('drawn-9'))
  await settled()
  expect(open(shelf, one).state.get()).toMatchObject({ canUndo: false, canRedo: false })
})

test('opening a project writes nothing of its content', async () => {
  const { kept, tab } = device()
  const here = await tab()
  const id = add(here, { ...sampleVilla(), name: 'Maison des Tilleuls' })
  await settled()
  const late = await tab({ isDeaf: true })
  open(here, id).run('Niveau', tree('drawn-1'))
  await settled()
  open(late, id)
  // Not even for a moment, in which the other tab could write too.
  for (let i = 0; i < 50; i++) {
    await Promise.resolve()
    expect(drawn(kept.get(id)!.project)).toEqual(['drawn-1'])
  }
  await settled()
  expect([here, late].map((shelf) => shelf.state.get().keeping)).toEqual(['kept', 'kept'])
  // And it shows at once what the other tab made.
  expect(drawn(keptOf(late, id).project)).toEqual(['drawn-1'])
})

test('what the device refuses is said in the list too, and a copy is offered', async () => {
  const { shelf, id } = await full()
  const copy = add(shelf, { ...sampleVilla(), name: 'Maison des Tilleuls (copie)' })
  await settled()
  const now = shelf.state.get()
  expect(now.unkept).toEqual([copy])
  expect(keepingText(now, shelf.isRead)).toBe("Cet appareil n'a pas pu garder vos derniers changements, et essaie encore. Enregistrez une copie pour ne rien perdre.")
  rename(shelf, null, keptOf(shelf, id), 'Maison du Verger')
  await settled()
  const names = files()
  await saveCopy(shelf, ...unkeptOf(shelf.state.get()))
  expect(names.map((name) => name.split(' - ')[0]).sort()).toEqual(['Maison des Tilleuls (copie)', 'Maison du Verger'])
})

test('a deletion that the device refuses is not silent either', async () => {
  const { shelf, id } = await full()
  remove(shelf, keptOf(shelf, id))
  await settled()
  expect(shelf.state.get()).toMatchObject({ keeping: 'refused', unkept: [id] })
  // There is nothing to copy of it.
  expect(unkeptOf(shelf.state.get())).toEqual([])
})

test('changes that come faster than they are written never look refused', async () => {
  const shelf = await device().tab()
  const desk = open(shelf, add(shelf, { ...sampleVilla(), name: 'Maison des Tilleuls' }))
  const said = new Set<string>()
  shelf.state.subscribe(() => said.add(shelf.state.get().keeping))
  for (let i = 0; i < 12; i++) {
    desk.run('Niveau', tree(`drawn-${i}`))
    // A write is on its way: a few of its steps are done, and the next change comes.
    for (let step = 0; step < i; step++) await Promise.resolve()
  }
  await settled()
  expect([...said]).toEqual(['kept'])
})

test('what was refused is written by itself as soon as there is room again', async () => {
  vi.useFakeTimers()
  const { kept, state, shelf, id } = await (async () => {
    const made = full()
    await vi.advanceTimersByTimeAsync(20)
    return made
  })()
  const desk = open(shelf, id)
  desk.run('Niveau', tree('drawn-1'))
  shelf.keepMine({ id: 'm1', name: 'Brique', kind: 'finish', finish: { pattern: 'brick', colour: '#8a4b38' } })
  await vi.advanceTimersByTimeAsync(10_000)
  expect(shelf.state.get()).toMatchObject({ keeping: 'refused', unkept: [id] })
  state.isRefusing = false
  await vi.advanceTimersByTimeAsync(10_000)
  expect(shelf.state.get()).toMatchObject({ keeping: 'kept', unkept: [] })
  expect(drawn(kept.get(id)!.project)).toEqual(['drawn-1'])
  expect(shelf.state.get().library).toHaveLength(1)
})

test('a tab from before an update says to reload, and first to save what it cannot keep', async () => {
  const { tab, update } = device()
  const shelf = await tab()
  const id = add(shelf, { ...sampleVilla(), name: 'Maison des Tilleuls' })
  await settled()
  const desk = open(shelf, id)
  update()
  expect(keepingText(shelf.state.get(), shelf.isRead)).toBe('archiBuilder a été mis à jour. Rechargez la page pour continuer.')
  desk.run('Niveau', tree('drawn-1'))
  await settled()
  expect(keepingText(shelf.state.get(), shelf.isRead)).toBe('archiBuilder a été mis à jour. Vos derniers changements ne sont pas gardés : enregistrez une copie, puis rechargez la page.')
  expect(unkeptOf(shelf.state.get()).map((kept) => kept.id)).toEqual([id])
})

test('a project that was never copied says so, one that came from a file does not', async () => {
  const shelf = await device().tab()
  const made = keptOf(shelf, add(shelf, sampleVilla()))
  expect(uncopiedText({ ...made, uncopied: 55 })).toBe('Jamais copié, 55 changements')
  const copied = keptOf(shelf, add(shelf, sampleVilla(), [], Date.now()))
  expect(uncopiedText({ ...copied, uncopied: 55 })).toBe('55 changements depuis la dernière copie')
  // Nobody noted it before.
  const { copied: _, ...old } = made
  expect(uncopiedText({ ...old, uncopied: 55 })).toBe('55 changements depuis la dernière copie')
  expect(needsCopy({ ...made, uncopied: 55 })).toBe(true)
})
