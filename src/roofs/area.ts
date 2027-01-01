import type { Point } from '../core/types'
import { arrange, edgesOf } from '../plan/arrangement'
import { area, contains, type Polygon } from '../plan/polygon'
import { moved, unit } from './net'
import { polygonsOf } from './rings'
import type { Surface } from './types'
import { lowerThan, partsWithin } from './under'

export interface AreaUnder {
  /** In square metres: where the ceiling is at least as high as the limit. */
  counted: number
  /** What is under it and does not count. */
  low: Polygon[]
  /** Where the ceiling has just that height. */
  lines: Array<[Point, Point]>
}

/**
 * The area of a room under a roof, counted from a height that the architect gives. `floor` is the height of its floor, and `ceiling` what is
 * above it. Where the roof does not reach, the room has another ceiling, and counts.
 */
export function areaUnder(room: Polygon, floor: number, limit: number, ceiling: Surface): AreaUnder {
  const { loops, lines } = lowerThan(ceiling, floor + limit)
  const under = loops.flatMap(polygonsOf)
  const isLow = (x: number, y: number) => contains(room, [x, y]) && under.some((polygon) => contains(polygon, [x, y]))
  // Far less than what can be drawn, and more than what the arrangement takes for the same point.
  const beside = 1e-6
  const low = under.length === 0 ? [] : arrange([room, ...under].flatMap(edgesOf), ([x, y], [dx, dy]) =>
    isLow(x - dy * beside, y + dx * beside) !== isLow(x + dy * beside, y - dx * beside)).faces().flatMap(({ polygon, inside }) => (isLow(...inside) ? [polygon] : []))
  return {
    counted: low.reduce((rest, polygon) => rest - area(polygon), area(room)),
    low,
    lines: lines.flatMap(([from, to]) => partsWithin([room.outer, ...room.holes], from, to).map(([start, end]): [Point, Point] =>
      [moved(from, unit(from, to), start), moved(from, unit(from, to), end)])),
  }
}
