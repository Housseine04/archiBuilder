import { createBoard } from '../src/edit/board'
import type { Choices, Touch } from '../src/edit/types'
import { createSession, emptyProject, projectRooms, type Command, type Element, type ElementType, type Id, type Point, type Project, type Value, type Wall } from '../src/project'

/** A hand on the drawing board, and an invented site: two storeys 3 m apart, and three compositions. */

export const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })
export const unknown: Value = { status: 'unknown' }

const add = (to: Extract<Command, { do: 'add' }>['to'], entry: { id: Id } & Record<string, unknown>): Command => ({ do: 'add', to, entry })
const layer = (role: string, thickness: number) => ({ name: role, role, thickness: given(thickness) })

export const SITE: Command[] = [
  { do: 'settings', field: ['areaRule'], to: 'finished-faces' },
  add('levels', { id: 'L0', name: 'RDC', elevation: given(0) }),
  add('levels', { id: 'L1', name: 'R+1', elevation: given(3) }),
  add('levels', { id: 'L2', name: 'Toiture', elevation: given(6) }),
  add('storeys', { id: 'ground', name: 'RDC', order: 0, level: 'L0' }),
  add('storeys', { id: 'first', name: 'R+1', order: 1, level: 'L1' }),
  // From inside to outside: 0.20 + 0.10 = 0.30 m.
  add('assemblies', { id: 'facade', name: 'Façade', layers: [layer('structure', 0.2), layer('insulation', 0.1)] }),
  add('assemblies', { id: 'light', name: 'Cloison', layers: [layer('structure', 0.1)] }),
  add('assemblies', { id: 'floor', name: 'Plancher', layers: [layer('structure', 0.2)] }),
]

const between = { base: { level: 'L0' }, top: { level: 'L1' } } as const
/** A façade follows its inside face, a partition its middle. */
export const FACADE: Choices['wall'] = { assembly: 'facade', line: 'left', external: true, ...between }
export const PARTITION: Choices['wall'] = { assembly: 'light', line: 'centre', external: false, ...between }

/** Zoomed in, lengths keep to 1 cm. */
export const CLOSE = 0.05

export function site(more: Command[] = [], start: Project = emptyProject('essai', 'Essai')) {
  const session = createSession(start)
  const apply = (label: string, commands: Command[]) => {
    const result = session.run(commands, { author: 'architect', label })
    return result.ok ? null : result.reason
  }
  for (const commands of Object.keys(start.levels).length > 0 ? [more] : [SITE, more]) {
    const problem = apply('Départ', commands)
    if (problem) throw new Error(problem)
  }
  const before = session.history().length
  const board = createBoard(session.project, (label, commands) => {
    const problem = apply(label, commands)
    if (!problem) board.update(session.project)
    return problem
  })
  board.setStorey('ground')

  const touch = (at: Point, own: Partial<Touch> = {}): Touch => ({ at, reach: CLOSE, ...own })
  const all = <T extends ElementType>(type: T) => Object.values(session.project.elements).filter((one): one is Extract<Element, { type: T }> => one.type === type)
  return {
    board, session, all,
    /** Touches the plan and lets go at the same place, once for each point. */
    tap(...points: Point[]) {
      for (const at of points) {
        board.down(touch(at))
        board.up(touch(at))
      }
    },
    /** One stroke, by small steps. */
    drag(from: Point, to: Point, own: Partial<Touch> = {}) {
      board.down(touch(from, own))
      for (const part of [0.3, 0.7, 1]) board.move(touch([from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part], own))
      board.up(touch(to, own))
    },
    hover: (at: Point, own: Partial<Touch> = {}) => board.hover(touch(at, own)),
    press: (at: Point, own: Partial<Touch> = {}) => board.down(touch(at, own)),
    move: (at: Point, own: Partial<Touch> = {}) => board.move(touch(at, own)),
    release: (at: Point, own: Partial<Touch> = {}) => board.up(touch(at, own)),
    walls: () => all('wall').map((wall) => wall.path.points),
    wall: (id: Id) => session.project.elements[id] as Wall,
    element: <T extends Element>(id: Id) => session.project.elements[id] as T,
    only: () => session.project.elements[board.state().selected[0]!]!,
    /** What the architect did, oldest first. */
    steps: () => session.history().slice(before).filter(({ undone }) => !undone).map(({ label }) => label),
    undo() {
      session.undo()
      board.update(session.project)
    },
    redo() {
      session.redo()
      board.update(session.project)
    },
    areas: () => Object.fromEntries([...projectRooms(session.project)].map(([id, { area }]) => [(session.project.elements[id] as { name?: string }).name, area === null ? null : Math.round(area * 1e4) / 1e4])),
    measures: () => board.state().overlay.flatMap((one) => (one.kind === 'measure' ? [Math.round(one.value * 1e4) / 1e4] : [])),
    figure: (field: string) => board.state().entries.find((entry) => entry.field === field)?.value,
    hint: () => board.state().hint!,
  }
}

export type Site = ReturnType<typeof site>

/** A wall that is already there. */
export const wallAt = (id: Id, points: Point[], kind: Choices['wall'] = PARTITION): Command => add('elements', { id, type: 'wall', storey: 'ground', path: { points }, ...kind })
export const openingAt = (id: Id, wall: Id, position: number, width: number, own: Record<string, unknown> = {}): Command =>
  add('elements', { id, type: 'opening', storey: 'ground', wall, kind: 'window', position: given(position), width: given(width), sill: given(0.9), height: given(1.2), ...own })
export const slabAt = (id: Id, points: Point[]): Command => add('elements', { id, type: 'slab', storey: 'ground', outline: { points }, holes: [], assembly: 'floor', top: { level: 'L0' } })
export const roomAt = (id: Id, name: string, at: Point): Command => add('elements', { id, type: 'room', storey: 'ground', name, at, use: 'interior' })
export const itemAt = (id: Id, model: Id, at: Point, rotation = 0): Command => add('elements', { id, type: 'item', storey: 'ground', model, at, rotation })

/** A rectangle of façades, 6 m by 4 m inside, drawn with the inside on the left. */
export const BOX: Command[] = [
  wallAt('south', [[0, 0], [6, 0]], FACADE), wallAt('east', [[6, 0], [6, 4]], FACADE),
  wallAt('north', [[6, 4], [0, 4]], FACADE), wallAt('west', [[0, 4], [0, 0]], FACADE),
]
