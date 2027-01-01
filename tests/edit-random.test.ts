import { expect, test } from 'vitest'
import { contentsOf } from '../src/core/shape'
import type { Opening, Point, Project } from '../src/project'
import { SHORTEST_WALL } from '../src/edit/limits'
import type { Choices, ToolId, Touch } from '../src/edit/types'
import { BOX, FACADE, given, itemAt, openingAt, PARTITION, roomAt, site, slabAt, unknown, wallAt, type Site } from './edit-hand'

/** The same numbers for the same seed. */
function dice(seed: number) {
  let state = seed
  const next = () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
  return {
    next,
    among: <T>(options: readonly T[]): T => options[Math.floor(next() * options.length)]!,
    chance: (part: number) => next() < part,
  }
}

const TOOLS: readonly ToolId[] = ['select', 'select', 'select', 'wall', 'wall', 'opening', 'slab', 'roof', 'stair', 'railing', 'pillar', 'lift', 'footing', 'room', 'item', 'section']
const CHOICES: readonly Partial<Choices>[] = [
  { wall: FACADE }, { wall: PARTITION }, { wall: { ...PARTITION!, line: 'right' } },
  { opening: { kind: 'door', width: given(0.9), height: given(2.1), sill: given(0) } }, { opening: { kind: 'window', width: unknown, height: unknown, sill: unknown } },
  { opening: { kind: 'glazed', width: given(2.4), height: given(2.2), sill: given(0), panels: 2 } },
  { slab: { assembly: 'floor', level: 'L0' } }, { roof: { assembly: 'floor', level: 'L1' } },
  { stair: { width: given(1), risers: given(17), thickness: unknown, from: { level: 'L0' }, to: { level: 'L1' }, corners: 'landing' } },
  { railing: { height: unknown, style: 'glass' } }, { pillar: { width: given(0.3), depth: given(0.3) } }, { footing: { depth: given(0.5) } },
  { room: { name: 'Séjour', use: 'interior' } }, { room: { name: 'Terrasse', use: 'terrace' } }, { item: { model: 'sofa', rotation: 0 } },
]

/** Why a project cannot be right, whatever was done. */
function faults(project: Project): string[] {
  return Object.values(project.elements).flatMap((element) => {
    const found: string[] = []
    const { problem } = contentsOf('elements', element)
    if (problem) found.push(`${element.id}: ${problem}`)
    if (element.type === 'opening' && project.elements[element.wall]?.type !== 'wall') found.push(`${element.id}: no wall`)
    if (element.type === 'wall') {
      for (const [i, to] of element.path.points.slice(1).entries()) {
        const from = element.path.points[i]!
        if (Math.hypot(to[0] - from[0], to[1] - from[1]) < SHORTEST_WALL - 1e-4) found.push(`${element.id}: too short`)
      }
    }
    return found
  })
}

/** One thing that a hand can do. */
function gesture({ board, session, steps, undo, redo }: Site, { next, among, chance }: ReturnType<typeof dice>): string {
  const reach = among([0.03, 0.08, 0.2])
  const corners = Object.values(session.project.elements).flatMap((element) => ('path' in element ? element.path.points : 'outline' in element ? element.outline.points : 'at' in element ? [element.at] : []))
  // Often on something that is there.
  const place = (): Point => (corners.length > 0 && chance(0.5) ? among(corners) : [next() * 12 - 2, next() * 9 - 2])
  const touch = (at = place()): Touch => ({ at, reach, ...(chance(0.1) && { isFree: true }), ...(chance(0.1) && { isStraight: true }) })
  const roll = next()
  if (roll < 0.3) {
    const at = touch()
    board.down(at)
    board.up(at)
    return `tap ${at.at}`
  }
  if (roll < 0.55) {
    const handles = board.state().overlay.flatMap((one) => (one.kind === 'handle' ? [one.at] : []))
    const [from, to] = [handles.length > 0 && chance(0.4) ? touch(among(handles)) : touch(), touch()]
    board.hover(from)
    board.down(from)
    board.move({ ...to, at: [(from.at[0] + to.at[0]) / 2, (from.at[1] + to.at[1]) / 2] })
    board.state()
    board.move(to)
    if (chance(0.15)) {
      const field = among(['length', 'radius', 'width', 'depth', 'shift', 'before'])
      const value = among([0, 0.05, 1.2, 3, 25, -1])
      board.type(field, value)
      board.up(to)
      return `drag ${from.at} to ${to.at} and type ${field} ${value}`
    }
    if (chance(0.1)) board.abandon()
    else board.up(to)
    return `drag ${from.at} to ${to.at}`
  }
  if (roll < 0.62) {
    board.hover(chance(0.2) ? null : touch())
    return 'hover'
  }
  if (roll < 0.7) {
    const { entries } = board.state()
    const field = entries.length > 0 ? among(entries).field : 'length'
    const value = among([0, 0.02, 0.5, 1.37, 2.5, 4, 45, -2])
    board.type(field, value)
    return `type ${field} ${value}`
  }
  if (roll < 0.78) {
    const tool = among(TOOLS)
    board.setTool(tool)
    return `tool ${tool}`
  }
  if (roll < 0.82) {
    board.choose(among(CHOICES))
    return 'choose'
  }
  if (roll < 0.86) {
    if (steps().length > 0) undo()
    return 'undo'
  }
  if (roll < 0.875) {
    redo()
    return 'redo'
  }
  const act = among([
    () => board.finish(), () => board.back(), () => board.tap(touch()), () => board.remove(), () => board.duplicate(), () => board.nudge([among([-0.05, 0.05]), 0]),
    () => board.nudge([0, 0.1]), () => board.turn(among([15, 90])), () => board.flip('hinge'), () => board.flip('side'), () => board.flip('direction'),
    () => board.setStorey(among(['ground', 'ground', 'first'])), () => board.select(Object.keys(session.project.elements).filter(() => chance(0.2))),
  ])
  act()
  return `${act}`
}

test.each([1, 2, 3, 4, 14])('two thousand gestures by chance leave a project that is right, and undo comes back to the start (%i)', { timeout: 120_000 }, (seed) => {
  const hand = site([
    ...BOX, wallAt('middle', [[3, 0], [3, 4]]), openingAt('window', 'south', 1, 1.2), openingAt('door', 'middle', 1, 0.9, { kind: 'door', sill: given(0) } as Partial<Opening>),
    slabAt('floor', [[0, 0], [6, 0], [6, 4], [0, 4]]), roomAt('room', 'Chambre', [4, 2]), itemAt('bed', 'bed-double', [5, 2]),
  ])
  const start = structuredClone(hand.session.project)
  for (const choice of CHOICES) hand.board.choose(choice)
  const chance = dice(seed)
  let last = ''
  for (let i = 0; i < 500; i++) {
    const before = hand.session.project
    try {
      last = gesture(hand, chance)
      // Everything that the screen shows is a number.
      expect(JSON.stringify(hand.board.state().overlay)).not.toContain('null,null')
    } catch (error) {
      throw new Error(`Gesture ${i}, ${last}`, { cause: error })
    }
    if (hand.session.project !== before) expect(faults(hand.session.project), `gesture ${i}: ${last}`).toEqual([])
    if (Object.keys(hand.session.project.elements).length > 60) {
      hand.board.setTool('select')
      hand.board.select(Object.keys(hand.session.project.elements).filter(() => chance.chance(0.7)))
      hand.board.remove()
    }
  }
  expect(hand.steps().length).toBeGreaterThan(20)
  while (hand.steps().length > 0) hand.undo()
  expect(hand.session.project).toEqual(start)
})
