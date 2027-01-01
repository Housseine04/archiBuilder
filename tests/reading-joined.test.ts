import { expect, test, vi } from 'vitest'
import { createWorkshop, type Workshop } from '../src/app/context'
import { blank, createDesk } from '../src/app/desk'
import { createOnlineDesk } from '../src/app/online/desk'
import type { Ask } from '../src/app/reading/gate'
import { onlineHome, type ReadingShelf } from '../src/app/reading/home'
import { keepingOf } from '../src/app/reading/keeping'
import { isElsewhere } from '../src/app/reading/marks'
import { openClaude } from '../src/app/reading/own'
import { createStore } from '../src/app/store'
import type { Command, Project, Wall, WrittenDimension } from '../src/core/types'
import { addressOf, Lost } from '../src/online/api'
import type { Line, LineState } from '../src/online/line'
import type { Online } from '../src/online/online'
import type { Opened } from '../src/online/types'
import { compare, findingsOf, layingOf, propose, rejected } from '../src/reading'
import type { SheetState } from '../src/reading/exchange'
import { recut, scaleFrom } from '../src/sheets/record'
import { device } from './projects-memory'
import { after, emptyVilla, groundLines, kept, OVERVIEW, sectionLines, SIZE } from './reading-villa'
import { put, signedIn } from './server-kit'

vi.stubGlobal('Worker', class extends EventTarget {
  postMessage() {}
  terminate() {}
})

/** The readings of every project of this device. */
const shelves = vi.hoisted(() => new Map<string, unknown>())
const shelfOf = (project: string): ReadingShelf => ({
  read: async () => structuredClone((shelves.get(project) ?? []) as SheetState[]),
  write: async (states) => void shelves.set(project, structuredClone(states)),
})
vi.mock('../src/app/reading/shelf', () => ({ readingShelf: (project: string) => shelfOf(project), eraseReadings: async (project: string) => void shelves.delete(project) }))

const shows = (sheet: string, to: object): Command[] => [{ do: 'set', in: 'sheets', id: sheet, field: ['shows'], to }]
const GROUND = { kind: 'plan', storey: 'storey0' }
const countWalls = ({ elements }: Project) => Object.values(elements).filter(({ type }) => type === 'wall').length

async function here(project: Project): Promise<Workshop> {
  const shelf = await device().tab()
  return createWorkshop({ shelf, online: {} as Online, leave: () => undefined }, createDesk(shelf, blank('a', null, project)), null)
}

test('on this device, a reading enters the project as soon as the architect says what its sheet shows', async () => {
  const workshop = await here(after(emptyVilla(), shows('plan0', { kind: 'unknown' })))
  const { readings } = workshop.own(openClaude)
  await readings.home.prepare('plan0', [OVERVIEW])
  await readings.home.paste('plan0', groundLines())
  await readings.refresh()
  const project = () => workshop.desk.state.get().project
  expect(countWalls(project())).toBe(0)

  workshop.desk.run('Ce que montre la feuille', shows('plan0', GROUND))
  // Six façades, six bearing walls and two partitions.
  await vi.waitFor(() => expect(countWalls(project())).toBe(14))
  // Taken back in one gesture, it stays out.
  workshop.desk.undo()
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(countWalls(project())).toBe(0)
  expect(project().sheets.plan0!.shows).toEqual(GROUND)
  workshop.dispose()
})

test('online, the server is asked once it knows what the sheet shows, and again when the connection was lost', async () => {
  const start = after(emptyVilla(), shows('plan0', { kind: 'unknown' }))
  const state = createStore({ project: start, views: [], steps: [], waiting: 0, canUndo: false, canRedo: false } as unknown as LineState)
  const line = { id: 'a', state, dispose: () => undefined } as unknown as Line
  const asked: string[] = []
  let isLost = true
  const reading = { ...kept('plan0', groundLines()), used: [] as string[] }
  const ask = async (what: string) => {
    asked.push(what)
    if (what === 'GET /api/projects/:id/readings') return [{ sheet: 'plan0', parts: [OVERVIEW], missing: [], reading }]
    if (isLost) throw new Lost()
    reading.used = ['sud']
    return []
  }
  const online = { client: { ask } } as unknown as Online
  const shelf = await device().tab()
  const workshop = createWorkshop({ shelf, online, leave: () => undefined }, createOnlineDesk(line), line)
  workshop.own(openClaude)
  const takes = () => asked.filter((what) => what === 'POST /api/projects/:id/readings').length
  const pause = () => new Promise((resolve) => setTimeout(resolve, 5))
  await pause()
  expect(takes()).toBe(0)

  const named = after(start, shows('plan0', GROUND))
  state.set({ project: named, waiting: 1 })
  await pause()
  expect(takes()).toBe(0)
  state.set({ waiting: 0 })
  await pause()
  expect(takes()).toBe(1)
  // The line says when the connection is back.
  isLost = false
  state.set({})
  await pause()
  expect(takes()).toBe(2)
  state.set({})
  await pause()
  expect(takes()).toBe(2)

  // What Claude saves is a step: the app reads again what it gave.
  const before = asked.length
  state.set({ steps: [{ id: 's1', label: 'Lecture avec Claude', author: 'claude', at: 1, undone: false }] })
  await pause()
  expect(asked.slice(before)).toEqual(['GET /api/projects/:id/readings'])
  workshop.dispose()
})

/** The ground floor was read on this device, and the architect refused one partition. */
function readHere(): { project: Project; states: SheetState[] } {
  const reading = kept('plan0', groundLines())
  const { commands, used } = propose(emptyVilla(), [reading])
  const read = after(emptyVilla(), commands, 'claude')
  const project = after(read, rejected(read, findingsOf(read, 'plan0').filter(({ entry }) => entry === 'lu.plan0.c2')))
  return { project, states: [{ sheet: 'plan0', parts: [OVERVIEW], missing: [], reading: { ...reading, used: used.plan0! } }, { sheet: 'coupe', parts: [OVERVIEW], missing: [], reading: null }] }
}

test('a project that goes online takes its readings with it, and so does its copy there: what was refused does not come back', async () => {
  const { iPad } = await signedIn()
  const [plan, section] = [crypto.randomUUID(), crypto.randomUUID()]
  // The sheets of an architect have such names.
  const { project, states } = JSON.parse(JSON.stringify(readHere()).replaceAll('plan0', plan).replaceAll('"coupe"', `"${section}"`)) as ReturnType<typeof readHere>
  await shelfOf('here').write(states)
  const id = await put(iPad, project)
  const ask = ((what: string, { at, body }: { at: Record<string, string>; body?: unknown }) => iPad.ask(`${what.split(' ')[0]} ${addressOf(what, at)}`, body)) as Ask
  await keepingOf(shelfOf, async () => undefined).brought('here', id, { client: { ask } } as unknown as Online)
  // The section was only prepared: nothing is lost by making its pictures again.
  expect((await onlineHome(ask, id).all()).map(({ sheet }) => sheet)).toEqual([plan])

  const copy = crypto.randomUUID()
  await iPad.ask(`POST /api/projects/${id}/duplicate`, { id: copy, name: 'Variante' })
  for (const where of [id, copy]) {
    const home = onlineHome(ask, where)
    await home.prepare(section, [OVERVIEW])
    await home.paste(section, sectionLines())
    const now = (await iPad.ask<Opened>(`GET /api/projects/${where}`)).project
    // The section gives the heights, and the thirteen walls that are left stay as they are.
    expect([countWalls(now), now.elements[`lu.${plan}.c2`], now.levels.level1!.elevation]).toMatchObject([13, undefined, { value: 3.2 }])
  }
})

test('a duplicate on this device keeps what was read, and a project that is erased leaves nothing', async () => {
  const { keeping } = (await import('../src/app/reading/part')).reading
  const { states } = readHere()
  await shelfOf('first').write(states)
  await keeping!.copied!('first', 'second')
  expect(await shelfOf('second').read()).toEqual(states)
  await keeping!.erased!('first')
  expect([await shelfOf('first').read(), await shelfOf('second').read()]).toEqual([[], states])
})

test('once the corners of a sheet are corrected, its reading is known to lie elsewhere', () => {
  const corners = [[0, 0], [SIZE[0], 0], [SIZE[0], SIZE[1]], [0, SIZE[1]]] as const
  const source = { corners, evened: false }
  const start = after(emptyVilla(), [{ do: 'set', in: 'sheets', id: 'plan0', field: ['source'], to: source }])
  const reading = kept('plan0', groundLines())
  const project = after(start, propose(start, [reading]).commands, 'claude')
  expect(isElsewhere(project, reading)).toBe(false)
  // Read once more, the eye of Claude is a little elsewhere: up to 2 pixels of its picture, which are 2 × 2960 / 1288 = 4.6 pixels of the sheet.
  expect(isElsewhere(project, kept('plan0', groundLines(2)))).toBe(false)
  // The left edge of the paper is 100 pixels further in.
  const moved = { ...source, corners: [[100, 0], corners[1], corners[2], [100, SIZE[1]]] as const }
  expect(isElsewhere(after(project, recut(project, 'plan0', moved, { width: 2900, height: SIZE[1] })), reading)).toBe(true)
})

test('a sheet whose scale alone was given is not laid down yet, and its reading says where it lies', () => {
  const start = emptyVilla()
  const reading = kept('plan0', groundLines())
  const project = after(start, propose(start, [reading]).commands, 'claude')
  // The figure at the top of the plan: 14.90 m between the pixels 493 and 1998 of the sheet.
  const top = { id: 'top', name: 'Cote', label: '14,90', sheet: 'plan0', at: [[493, 241], [1998, 241]], value: 14.9 } as unknown as WrittenDimension
  const scaled = after(project, scaleFrom(project, top))
  expect(scaled.sheets.plan0!.placed!.at).toEqual([0, 0])
  // Read again, the sheet still says what is drawn.
  expect(compare(scaled, reading)!.differences).toEqual([])

  for (const before of [project, scaled]) {
    const placed = layingOf(before, reading)!
    // The left bottom corner of the façades is at the pixel 493, 1564: 4.88 m from the left edge and (2121 - 1564) / 101.01 = 5.51 m from the bottom of the paper.
    expect(placed.at[0]).toBeCloseTo(-4.88, 1)
    expect(placed.at[1]).toBeCloseTo(-5.51, 1)
    const laid = after(before, [{ do: 'set', in: 'sheets', id: 'plan0', field: ['placed'], to: placed }])
    expect(compare(laid, reading)!.differences).toEqual([])
    // One wall taken away and read again comes back where it was, to the millimetre.
    const without = after(laid, [{ do: 'remove', from: 'elements', id: 'lu.plan0.r5' }])
    const [back] = compare(without, reading)!.differences
    const again = after(without, back!.commands, 'claude')
    expect(again.elements['lu.plan0.r5']).toMatchObject({ path: (project.elements['lu.plan0.r5'] as Wall).path })
  }
})
