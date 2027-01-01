import { flatten } from '../core/path'
import type { Param, Path, Point, Project, Roof } from '../core/types'
import { resolve } from '../core/values'
import { contains, signedArea } from '../plan/polygon'
import { roofOf } from '../roofs'
import { axis } from './ghost'
import { MARK } from './limits'
import { dot, from as going, gap, leftOf, middleOf, minus, times, towards } from './plane'
import type { Choices, Overlay } from './types'

/** A side of a roof. Those of the holes come after those of the outline, as in the project. */
export interface Side {
  index: number
  from: Point
  to: Point
  along: Point
  /** Towards the roof. */
  inwards: Point
  isCurved: boolean
}

/** A place in the slope of a side: along it from its first point, and from the edge up the slope. */
export interface SlopePlace {
  side: number
  along: number
  up: number
}

const ALIGNED = 1e-3

export function sidesOf({ outline, holes }: Pick<Roof, 'outline' | 'holes'>): Side[] {
  return [outline, ...holes].flatMap((path, ring) => {
    const turn = (signedArea(flatten(path, true)) > 0) === (ring === 0) ? 1 : -1
    return path.points.map((from, i) => {
      const to = path.points[(i + 1) % path.points.length]!
      const along = towards(from, to)
      return { from, to, along, inwards: times(leftOf(along), turn), isCurved: (path.bulges?.[i] ?? 0) !== 0 }
    })
  }).map((side, index) => ({ ...side, index }))
}

/** The slopes of a new roof. */
export function slopesFor(outline: Path, form: NonNullable<NonNullable<Choices['roof']>['form']>, slope: Param): Record<number, Param> {
  const sides = sidesOf({ outline, holes: [] })
  const longest = sides.reduce((best, side) => (gap(side.from, side.to) > gap(best.from, best.to) + ALIGNED ? side : best))
  const isSloped = (side: Side) => form === 'all' || (form === 'one' && side === longest)
    || (form === 'two' && Math.abs(dot(side.inwards, longest.along)) < ALIGNED)
  return Object.fromEntries(sides.filter(isSloped).map(({ index }) => [index, slope]))
}

/** Distances in plan from a side, as distances up its slopes, and back. Null while one of them is unknown. */
function climbOf(project: Project, roof: Roof, side: number): { up(inwards: number): number; inwards(up: number): number } | null {
  const radians = (param: Param | undefined) => ((param && resolve(project, param)) ?? Number.NaN) * (Math.PI / 180)
  const upper = roof.sides?.[side]?.upper
  const [first, second, height] = [radians(roof.slopes[side]), radians(upper?.slope), upper ? resolve(project, upper.height) ?? Number.NaN : Infinity]
  if (Number.isNaN(first) || Number.isNaN(height) || (upper && Number.isNaN(second))) return null
  const bend = height / Math.tan(first)
  return {
    up: (inwards) => Math.min(inwards, bend) / Math.cos(first) + (inwards > bend ? (inwards - bend) / Math.cos(second) : 0),
    inwards: (up) => {
      const before = bend / Math.cos(first)
      return up > before ? bend + (up - before) * Math.cos(second) : up * Math.cos(first)
    },
  }
}

/** Where a point of the plan is in the slope of a side, whether the slope reaches it or not. */
export function placeIn(project: Project, roof: Roof, side: number, at: Point): SlopePlace | null {
  const [own, climb] = [sidesOf(roof)[side], climbOf(project, roof, side)]
  if (!own || !climb || own.isCurved) return null
  const way = minus(at, own.from)
  return { side, along: dot(way, own.along), up: climb.up(dot(way, own.inwards)) }
}

/** The slope that is over a point. Null where there is none, or none that is known. */
export function slopeAt(project: Project, roof: Roof, at: Point): SlopePlace | null {
  const answer = roofOf(project, roof)
  const plane = answer.ok ? answer.made.surfaces[0]!.find(({ polygon }) => contains(polygon, at)) : undefined
  const places = (plane?.sides ?? []).flatMap((side) => placeIn(project, roof, side, at) ?? [])
  return places.find(({ side, along }) => along >= 0 && along <= gap(sidesOf(roof)[side]!.from, sidesOf(roof)[side]!.to)) ?? places[0] ?? null
}

/** In plan, a place given in the slope of a side. */
export function pointAt(project: Project, roof: Roof, { side, along, up }: SlopePlace): Point | null {
  const [own, climb] = [sidesOf(roof)[side], climbOf(project, roof, side)]
  return own && climb ? going(going(own.from, own.along, along), own.inwards, climb.inwards(up)) : null
}

/** What tells a sloped roof from a flat one in plan: an arrow down each slope and, as soon as the slopes are known, the lines between them. */
export function slopeMarks(project: Project, roof: Roof): Overlay[] {
  if (Object.keys(roof.slopes).length === 0) return []
  const answer = roofOf(project, roof)
  const lines = answer.ok ? answer.made.lines.map(({ from, to }) => axis([from[0], from[1]], [to[0], to[1]])) : []
  const arrows = sidesOf(roof).filter(({ index }) => roof.slopes[index]).flatMap(({ from, to, along, inwards }) => {
    const foot = going(middleOf(from, to), inwards, MARK.arrow / 2)
    const barb = (side: number) => going(going(foot, inwards, MARK.arrow / 2), along, (side * MARK.arrow) / 3)
    return [axis(going(foot, inwards, MARK.arrow * 2), foot), axis(barb(1), foot, barb(-1))]
  })
  return [...lines, ...arrows]
}
