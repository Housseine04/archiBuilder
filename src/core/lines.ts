import { axisOf, placeOn } from './ends'
import type { Axis } from './ends'
import { effectOf } from './effect'
import type { Shift } from './effect'
import { list, quoted } from './french'
import { layerWays } from './layers'
import { leftBehind } from './left-behind'
import { movedBy, told } from './motions'
import type { Bound, Id, Project } from './types'
import { clean, differ, known } from './values'
import { leftGlobals, withWrites, writesBetween } from './writes'
import type { Write } from './writes'

/** Lengths that follow each other in the building, each one from a place to the next. */
export interface Line {
  axis: Axis
  bounds: readonly Bound[]
  /** How far each place is along the axis. */
  at: readonly number[]
  /** The lengths between them, in the model. */
  lengths: readonly number[]
  /** The direction that the figures give themselves, in degrees. */
  along?: number
}

/** One way to give a line its lengths. */
export interface Way {
  writes: Write[]
  /** What moves, in French. Empty when everything is already in its place. */
  text: string
  moves: Id[]
}

/** Sums of decimal metres are not exact. */
const SAME = 1e-5

/** Where figures that follow each other are in the model. Undefined when they are not on one line, or while a value is missing. */
export function lineThrough(project: Project, bounds: readonly Bound[], along?: number): Line | undefined {
  const axis = axisOf(project, bounds, along)
  const at = axis ? bounds.map((bound) => placeOn(project, bound, axis)) : []
  if (!axis || !at.every((place) => place !== undefined)) return undefined
  return { axis, bounds, at, lengths: at.slice(1).map((place, i) => clean(Math.abs(place - at[i]!))), ...(along !== undefined && { along }) }
}

export const totalOf = ({ at }: Line) => clean(Math.abs(at.at(-1)! - at[0]!))

/**
 * The ways to give these lengths to a line. Level 0,00 never moves, and neither does the level of a height between a level and something else.
 * Otherwise one end stays in place, or the other one. The first way is the one that moves the fewest things.
 */
export function waysTo(project: Project, line: Line, lengths: readonly number[]): Way[] | { problem: string } {
  const { axis, bounds, at } = line
  const inside = layerWays(project, line, lengths)
  if (inside) return 'problem' in inside ? inside : inside.map((way) => ({ ...way, text: way.text + leaving(project, withWrites(project, way.writes)) }))
  const sign = at.at(-1)! < at[0]! ? -1 : 1
  const from = lengths.reduce<number[]>((places, length) => [...places, places.at(-1)! + sign * length], [0])
  const shiftsFrom = (fixed: number): Shift[] => bounds.map((bound, i) => ({ bound, by: rounded(at[fixed]! - from[fixed]! + from[i]! - at[i]!) }))

  const plans = fixedOf(line).map(shiftsFrom).flatMap((shifts) => [shifts, ...withLevelsBeyond(project, line, shifts)])
  const ways: Array<Way & { size: number }> = []
  let problem = ''
  for (const shifts of plans) {
    const effect = effectOf(project, axis, shifts)
    if ('problem' in effect) {
      problem ||= effect.problem
      continue
    }
    const moved = lineThrough(effect.project, bounds, line.along)
    if (!moved || moved.lengths.some((length, i) => differ(length, lengths[i]!, SAME))) {
      problem ||= "ce qu'elle mesure ne peut pas aller là sans déformer le reste"
      continue
    }
    const writes = writesBetween(project, effect.project)
    const left = leftGlobals(project, writes).map((id) => quoted(project.globals[id]!.name))
    const text = `${told(project, effect.motions)}${left.length > 0 ? `, sans plus suivre ${list(left)}` : ''}${leaving(project, effect.project)}`
    const way = { writes, text, moves: movedBy(effect.motions), size: effect.motions.length }
    if (!ways.some(({ text }) => text === way.text)) ways.push(way)
  }
  return ways.length > 0 ? ways.sort((a, b) => a.size - b.size) : { problem }
}

function leaving(before: Project, after: Project): string {
  const left = leftBehind(before, after)
  return left && `, mais ${left}`
}

const rounded = (by: number) => (Math.abs(by) < SAME ? 0 : clean(by))

/** The places that can stay while the others move. */
function fixedOf({ axis, bounds, at }: Line): number[] {
  const ends = [0, at.length - 1]
  if (axis !== 'up') return ends
  const levels = bounds.flatMap(({ kind }, i) => (kind === 'level' ? [i] : []))
  const nearest = levels.sort((a, b) => Math.abs(at[a]!) - Math.abs(at[b]!))[0]
  return nearest === undefined ? ends : [nearest]
}

/** The same, with the levels above those that go up or down: what is built there keeps its heights. Under level 0,00, those below. */
function withLevelsBeyond(project: Project, { bounds, at }: Line, shifts: readonly Shift[]): Shift[][] {
  const moving = shifts.filter(({ bound, by }) => bound.kind === 'level' && by !== 0)
  const outermost = moving.toSorted((a, b) => Math.abs(placeOf(b)) - Math.abs(placeOf(a)))[0]
  if (!outermost) return []
  const [edge, own] = [placeOf(outermost), new Set(bounds.map((bound) => (bound.kind === 'level' ? bound.level : '')))]
  const beyond = Object.values(project.levels).filter(({ id, elevation }) => {
    const height = known(elevation)
    return height !== undefined && !own.has(id) && (edge >= 0 ? height > edge : height < edge)
  })
  return beyond.length > 0 ? [[...shifts, ...beyond.map(({ id }): Shift => ({ bound: { kind: 'level', level: id }, by: outermost.by }))]] : []

  function placeOf({ bound }: Shift) {
    return at[bounds.indexOf(bound)]!
  }
}
