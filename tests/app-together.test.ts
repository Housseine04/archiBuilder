import { describe, expect, test } from 'vitest'
import { follow, forgetOffline } from '../src/app/draft/follow'
import { firstStep } from '../src/app/first-step'
import { createSelection } from '../src/app/selection'
import { createStore } from '../src/app/store'
import { titlesOf } from '../src/app/titles'
import type { DeskState } from '../src/app/desk'
import { createBoard } from '../src/edit/board'
import { OFFLINE } from '../src/online/line'
import { emptyProject, type Command, type Id } from '../src/project'
import { site, unknown } from './edit-hand'

/** One storey has a wall, the other one too. */
const WALLS: Command[] = (['ground', 'first'] as const).map((storey, i) => ({
  do: 'add', to: 'elements', entry: {
    id: `wall-${storey}`, type: 'wall', storey, path: { points: [[0, 0], [5, 0]] }, assembly: 'light', line: 'centre', external: false,
    base: { level: `L${i}` }, top: { level: `L${i + 1}` },
  },
}))

/** The plan and the rest of the app, on the same project. */
function open() {
  const { board, session, tap, undo } = site(WALLS)
  const desk = { state: createStore({ project: session.project } as DeskState) }
  const selection = createSelection(desk)
  const revealed: Array<readonly Id[]> = []
  const start = () => follow(board, desk, selection, (ids) => revealed.push(ids))
  return { board, session, desk, selection, revealed, start, tap, undo }
}

describe('the plan and the maquette choose together', () => {
  test('what is touched on the plan is chosen everywhere', () => {
    const { selection, start, tap } = open()
    start()
    tap([2, 0])
    expect(selection.state.get()).toMatchObject({ ids: ['wall-ground'], storey: 'ground' })
  })

  test('what is touched in the maquette takes the plan to its storey, and brings it into sight', () => {
    const { board, selection, revealed, start } = open()
    start()
    selection.select(['wall-first'])
    expect(board.state()).toMatchObject({ storey: 'first', selected: ['wall-first'] })
    expect(revealed).toEqual([['wall-first']])
    // The choices of the new storey are at its own levels.
    board.choose({ wall: { assembly: 'light', line: 'centre', external: false, base: { level: 'L1' }, top: { level: 'L2' } } })
    selection.goTo('ground')
    expect(board.state()).toMatchObject({ storey: 'ground', choices: { wall: { base: { level: 'L0' }, top: { level: 'L1' } } } })
  })

  test('what was chosen while the plan was away is there when it comes back', () => {
    const { board, selection, revealed, start } = open()
    selection.select(['wall-first'])
    start()
    expect(board.state()).toMatchObject({ storey: 'first', selected: ['wall-first'] })
    expect(revealed).toEqual([['wall-first']])
  })

  test('asked twice, the same element is shown twice', () => {
    const { selection, revealed, start } = open()
    start()
    selection.seek(['wall-ground'])
    selection.seek(['wall-ground'])
    expect(revealed).toEqual([['wall-ground'], ['wall-ground']])
  })

  test('another storey on the plan is the one of the whole app', () => {
    const { board, selection, start } = open()
    const stop = start()
    board.setStorey('first')
    expect(selection.state.get().storey).toBe('first')
    stop()
    board.setStorey('ground')
    expect(selection.state.get().storey).toBe('first')
  })

  test('what is gone is no longer chosen', () => {
    const { desk, selection } = open()
    selection.select(['wall-ground', 'wall-first', 'nowhere'])
    expect(selection.state.get().ids).toEqual(['wall-ground', 'wall-first'])
    const { 'wall-ground': _, ...elements } = desk.state.get().project.elements
    desk.state.set({ project: { ...desk.state.get().project, elements } })
    expect(selection.state.get().ids).toEqual(['wall-first'])
  })
})

test('the words about a connection that was lost leave the plan when it is back, and nothing else does', () => {
  let answer = OFFLINE
  const offline = createBoard(site(WALLS).session.project, () => answer)
  offline.setStorey('ground')
  let back = () => {}
  forgetOffline(offline, { onBack: (listener) => { back = listener; return () => undefined } })
  const draw = () => { offline.select(['wall-ground']); offline.remove() }
  draw()
  expect(offline.state().hint).toEqual({ text: OFFLINE, isRefusal: true })
  back()
  expect([offline.state().hint?.isRefusal, offline.state().selected]).toEqual([false, ['wall-ground']])
  answer = 'Ce mur porte un toit.'
  draw()
  back()
  expect(offline.state().hint).toEqual({ text: answer, isRefusal: true })
})

describe('the first step of a project without a volume', () => {
  test('goes from the storeys to the walls, then to what still waits', () => {
    expect(firstStep(emptyProject('essai', 'Essai')).on).toBe('storeys')
    const { session } = site()
    expect(firstStep(session.project).on).toBe('draft')
    // The name of a room makes no volume.
    session.run([{ do: 'add', to: 'elements', entry: { id: 'room', type: 'room', storey: 'ground', name: 'Séjour', use: 'interior', at: [1, 1] } }], { author: 'architect', label: 'Pièce' })
    expect(firstStep(session.project).on).toBe('draft')
    session.run([{ do: 'add', to: 'elements', entry: { id: 'pillar', type: 'pillar', storey: 'ground', outline: { points: [[1, 1], [1.3, 1], [1.3, 1.3], [1, 1.3]] }, base: { level: 'L0' }, top: { level: 'L1', offset: unknown } } }], { author: 'architect', label: 'Poteau' })
    expect(firstStep(session.project).on).toBe('questions')
  })
})

test('the parts of the model are named for other software, and those that have no name are counted on each storey', () => {
  const { session } = site(WALLS)
  session.run([{ do: 'add', to: 'elements', entry: { ...session.project.elements['wall-ground']!, id: 'other', path: { points: [[0, 4], [5, 4]] } } }], { author: 'architect', label: 'Mur' })
  session.run([{ do: 'set', in: 'elements', id: 'wall-first', field: ['name'], to: 'Refend' }], { author: 'architect', label: 'Nom' })
  expect(Object.fromEntries(titlesOf(session.project))).toEqual({ 'wall-ground': 'Mur 1', other: 'Mur 2', 'wall-first': 'Refend' })
})
