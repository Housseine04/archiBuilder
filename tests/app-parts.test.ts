import { expect, test, vi } from 'vitest'
import { createWorkshop, type Workshop } from '../src/app/context'
import { blank, createDesk } from '../src/app/desk'
import type { SavedView } from '../src/app/keep'
import { allSteps } from '../src/app/online/history'
import { sizeText } from '../src/app/online/size'
import type { Part } from '../src/app/part'
import { PARTS } from '../src/app/part-list'
import { createBringer } from '../src/app/projects/bring'
import { troubleOf } from '../src/app/projects/trouble'
import type { Online } from '../src/online/online'
import type { Step } from '../src/online/types'
import { emptyProject } from '../src/project'
import { device } from './projects-memory'

vi.stubGlobal('Worker', class extends EventTarget {
  postMessage() {}
  terminate() {}
})

const kept = (id: string) => blank(id, null, emptyProject(id, `Maison ${id}`))

async function workshop(): Promise<Workshop> {
  const shelf = await device().tab()
  return createWorkshop({ shelf, online: {} as Online, leave: () => undefined }, createDesk(shelf, kept('a')), null)
}

test('what goes with a project is made once, shared, and left with it', async () => {
  const [one, other] = [await workshop(), await workshop()]
  const ended = vi.fn()
  const make = vi.fn((_: Workshop) => ({ dispose: ended }))
  expect(one.own(make)).toBe(one.own(make))
  expect(make).toHaveBeenCalledTimes(1)
  expect(other.own(make)).not.toBe(one.own(make))
  one.dispose()
  expect(ended).toHaveBeenCalledTimes(1)
  other.dispose()
})

test('what Claude proposes in a project of this device is one step to undo, as any other', async () => {
  const { desk, dispose } = await workshop()
  expect(desk.run('Nom', [{ do: 'rename', name: 'Maison du Verger' }], 'claude')).toBe(null)
  expect(desk.state.get().project.name).toBe('Maison du Verger')
  desk.undo()
  expect(desk.state.get().project.name).toBe('Maison a')
  dispose()
})

test('a project goes online with what the parts keep, and the next attempt sends only what did not arrive', async () => {
  const brought: string[] = []
  let isLost = true
  const files: Part = {
    keeping: {
      async brought(from, to) {
        brought.push(`${from} > ${to}`)
        if (isLost) throw new Error('Lost')
      },
    },
  }
  let sent = 0
  const bring = createBringer({ bring: async () => `online-${++sent}` } as unknown as Online, [{}, files])
  await expect(bring(kept('a'))).rejects.toThrow('Lost')
  isLost = false
  expect(await bring(kept('a'))).toBe('online-1')
  expect(brought).toEqual(['a > online-1', 'a > online-1'])
  // Changed since, it is another state of the project, which goes as a whole.
  expect(await bring({ ...kept('a'), revision: 4 })).toBe('online-2')
})

test('the screens stay calm: five tabs at most, and two pages in « Plans »', () => {
  // Dessin, Maquette, Visite and Plans are those of the app.
  expect(4 + PARTS.filter(({ screen }) => screen).length).toBeLessThanOrEqual(5)
  expect(1 + PARTS.filter(({ page }) => page).length).toBeLessThanOrEqual(2)
  const panels = PARTS.flatMap(({ panels = [] }) => panels.map(({ id }) => id))
  expect(new Set(panels).size).toBe(panels.length)
  for (const { opens } of PARTS.flatMap(({ entries = [] }) => entries)) if (typeof opens === 'string') expect(panels).toContain(opens)
})

test('a view saved before there were people and surroundings is still good', () => {
  const view: SavedView = {
    id: 'v1', name: 'Matin', camera: { position: [12, -9, 6], target: [5, 4, 1.5], field: 40 },
    display: { furniture: true, labels: false, storey: null, apart: 0, cut: null, sun: null },
  }
  expect(troubleOf({ ...kept('a'), views: [view] })).toBe(null)
  expect(troubleOf({ ...kept('a'), views: [{ ...view, display: { ...view.display, people: true, surroundings: false } }] })).toBe(null)
  expect(troubleOf({ ...kept('a'), views: [{ ...view, display: { ...view.display, people: 'oui' as never } }] })).toBe('damaged')
})

test('older steps come before the recent ones, which say what was cancelled since', () => {
  const step = (id: string, at: number, undone = false): Step => ({ id, label: id, author: 'architect', at, undone })
  expect(allSteps([step('a', 1), step('b', 2)], [step('b', 2, true), step('c', 3)])).toEqual([step('a', 1), step('b', 2, true), step('c', 3)])
})

test('sizes are written as one says them', () => {
  // 1 Mo = 1024 × 1024 o.
  expect([0, 900, 1023.6 * 1024, 1.25 * 1024 ** 2, 48 * 1024 ** 2, 4 * 1024 ** 3].map(sizeText)).toEqual(['0 o', '900 o', '1 Mo', '1,3 Mo', '48 Mo', '4 Go'])
})
