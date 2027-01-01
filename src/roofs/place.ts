import type { Point } from '../core/types'
import { area, contains, type Polygon } from '../plan/polygon'
import { dot, leftOf, moved, SAME, unit } from './net'
import { polygonsOf, within } from './rings'
import { cosOf, sinOf, slopesOf, type Line, type Slope } from './slopes'
import type { RoofForm, Surface } from './types'

/** Why nothing can be placed on a side, after the name of what was to be there. */
export const NO_SLOPE = "est sur un côté courbe ou sans pente"

/** The slope of a side, flattened in plan: where a distance along the side and a distance up the slope are. */
export interface SlopeFrame {
  at(along: number, inwards: number): Point
  /** How far inwards of the outline a point is, for a distance measured up the slopes, and on which of them. */
  climb(up: number): { inwards: number; run: 0 | 1 }
  /** Its slopes at a depth under the top. */
  slopes(depth: number): Slope[]
}

/** Null for a side that is curved, that has no slope or that does not exist. */
export function slopeFrame(form: RoofForm, side: number): SlopeFrame | null {
  const own = form.sides.get(side)
  const starts = form.rings.flatMap(({ points, sides }) => points.flatMap((point, i) => (sides[i] === side ? [[point, points[(i + 1) % points.length]!] as const] : [])))
  if (!own || own.slope === null || starts.length !== 1) return null
  const [start, end] = starts[0]!
  const along = unit(start, end)
  const line: Line = { at: start, along, drawn: [{ side, from: dot(start, along), to: dot(end, along) }], form: own, front: null, inwards: 0 }
  const bend = own.upper ? own.upper.from / sinOf(own.slope) : Infinity
  return {
    at: (place, inwards) => moved(moved(start, along, place), leftOf(along), inwards),
    climb: (up) => (up <= bend ? { inwards: up * cosOf(own.slope!), run: 0 }
      : { inwards: bend * cosOf(own.slope!) + (up - bend) * cosOf(own.upper!.slope), run: 1 }),
    slopes: (depth) => slopesOf(form, line, depth),
  }
}

/** The rectangle between two distances along a side and two distances inwards, anticlockwise from its lowest corner at the start of the side. */
export const rectangle = (frame: SlopeFrame, [left, right]: readonly [number, number], [low, high]: readonly [number, number]): Point[] =>
  [frame.at(left, low), frame.at(right, low), frame.at(right, high), frame.at(left, high)]

/** The plane of a surface that is on a given slope and that holds some shapes completely. Those in `touching` may go as far as its edge. */
export function holder(surface: Surface, { plane }: Slope, loops: ReadonlyArray<readonly Point[]>, touching: ReadonlyArray<readonly Point[]> = []): number {
  return surface.findIndex((one) => Math.hypot(one.rise[0] - plane.rise[0], one.rise[1] - plane.rise[1]) < 1e-9 && Math.abs(one.level - plane.level) < 1e-6
    && loops.every((loop) => holds(one.polygon, loop, EDGE)) && touching.every((loop) => holds(one.polygon, loop, -SAME)))
}

/** In metres: an opening that is closer to the edge of its slope has nothing around it. */
const EDGE = 1e-3

const holds = (polygon: Polygon, loop: readonly Point[], gap: number) => loop.every((point) => contains(polygon, point, -gap))
  && ![polygon.outer, ...polygon.holes].flat().some((point) => contains({ outer: [...loop], holes: [] }, point, gap))

/** The lines around a convex shape that runs anticlockwise. */
export const limitsOf = (shape: readonly Point[]) => shape.map((at, i) => ({ at, inwards: leftOf(unit(at, shape[(i + 1) % shape.length]!)) }))

/** Whether two convex shapes have a part in common. */
export function overlap(a: readonly Point[], b: readonly Point[]): boolean {
  return polygonsOf(within([[...a]], limitsOf(b))).some((polygon) => area(polygon) > EDGE ** 2)
}

/** The same surface with holes, each in the plane that is named beside it. */
export const pierced = (surface: Surface, holes: ReadonlyArray<{ plane: number; loops: readonly Point[][] }>): Surface => surface.map((plane, i) => {
  const own = holes.filter((hole) => hole.plane === i).flatMap(({ loops }) => loops.map((loop) => loop.toReversed()))
  return own.length === 0 ? plane : { ...plane, polygon: { outer: plane.polygon.outer, holes: [...plane.polygon.holes, ...own] } }
})
