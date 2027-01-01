import type { Point } from '../core/types'
import { contains } from '../plan/polygon'
import type { Volume } from '../shapes/types'
import { cross, distance, dot, minus, moved, SAME, unit } from './net'
import { kept, merged, polygonsOf } from './rings'
import { heightOn } from './slopes'
import { between } from './solid'
import type { BuiltRoof, Surface } from './types'

/** The height of a surface at a place: the lowest one where it has an upright step. Null where there is no roof. */
export function heightAt(surface: Surface, point: Point): number | null {
  const heights = surface.filter(({ polygon }) => contains(polygon, point, SAME)).map((plane) => heightOn(plane, point))
  return heights.length === 0 ? null : Math.min(...heights)
}

/** A part of a line under one plane: two distances from its first point, and the heights there. */
export interface Stretch {
  from: number
  to: number
  low: number
  high: number
}

/**
 * The heights of a surface along a line, from its first point to its last. `low` is the height at `from`, `high` the one at `to`.
 * Two stretches that follow each other have the same height where they meet, except at an upright step. Where there is no roof, there is none.
 */
export function heightsAlong(surface: Surface, from: Point, to: Point): Stretch[] {
  const along = unit(from, to)
  const at = (place: number) => moved(from, along, place)
  const stretches = (side: 1 | -1, taken: readonly Stretch[]) => surface.flatMap((plane) => without(partsWithin(loopsOf(plane), from, to, side), taken).map(([start, end]): Stretch =>
    ({ from: start, to: end, low: heightOn(plane, at(start)), high: heightOn(plane, at(end)) })))
  const left = stretches(1, [])
  // Along an edge with the roof on its right.
  return [...left, ...stretches(-1, left)].sort((a, b) => a.from - b.from || a.to - b.to)
}

const without = (parts: Array<[number, number]>, taken: readonly Stretch[]) => taken.reduce((rest, { from, to }) =>
  rest.flatMap(([start, end]): Array<[number, number]> => [[start, Math.min(end, from)], [Math.max(start, to), end]]).filter(([start, end]) => end - start > SAME), parts)

const loopsOf = ({ polygon }: Surface[number]) => [polygon.outer, ...polygon.holes]

/** The parts of a line inside some loops, as distances from its first point. A part that runs along an edge counts when the inside is on that side: 1 for the left. */
export function partsWithin(loops: ReadonlyArray<readonly Point[]>, from: Point, to: Point, side: 1 | -1 = 1): Array<[number, number]> {
  const along = unit(from, to)
  const length = distance(from, to)
  const stops = [0, length]
  for (const loop of loops) {
    for (const [i, a] of loop.entries()) {
      const b = loop[(i + 1) % loop.length]!
      const [p, q] = [cross(along, minus(a, from)), cross(along, minus(b, from))]
      for (const [away, point] of [[p, a], [q, b]] as const) if (Math.abs(away) < SAME) stops.push(dot(minus(point, from), along))
      if (Math.min(p, q) < -SAME && Math.max(p, q) > SAME) stops.push(dot(minus(moved(a, minus(b, a), p / (p - q)), from), along))
    }
  }
  const sorted = stops.filter((stop) => stop >= 0 && stop <= length).sort((a, b) => a - b)
  const [outer = [], ...holes] = loops as Point[][]
  const left: Point = [-along[1], along[0]]
  const parts: Array<[number, number]> = []
  for (const [i, end] of sorted.slice(1).entries()) {
    const start = sorted[i]!
    if (end - start < SAME || !contains({ outer, holes }, moved(moved(from, along, (start + end) / 2), left, 2 * side * SAME))) continue
    const last = parts.at(-1)
    if (last && start - last[1] < SAME) last[1] = end
    else parts.push([start, end])
  }
  return parts
}

/** Everything above what one sees from below, up to a height that is above all of it: taken from a wall, it makes the wall end under the roof. */
export const aboveCeiling = ({ ceiling }: Pick<BuiltRoof, 'ceiling'>, height: number): Volume => between(flatOver(ceiling, height), ceiling)

/** The same downwards, from what one sees from below to a height that is under all of it. */
export const belowCeiling = ({ ceiling }: Pick<BuiltRoof, 'ceiling'>, height: number): Volume => between(ceiling, flatOver(ceiling, height))

const flatOver = (surface: Surface, level: number): Surface =>
  polygonsOf(merged(surface.map(loopsOf))).map((polygon) => ({ sides: [], run: 0, slope: 0, rise: [0, 0], level, polygon }))

/** The parts of a surface that are lower than a height, and the lines where it has that height. */
export function lowerThan(surface: Surface, height: number): { loops: Point[][][]; lines: Array<[Point, Point]> } {
  const loops: Point[][][] = []
  const lines: Array<[Point, Point]> = []
  for (const plane of surface) {
    const steepness = Math.hypot(...plane.rise)
    if (steepness === 0) {
      if (plane.level < height) loops.push(loopsOf(plane))
      continue
    }
    const down: Point = [-plane.rise[0] / steepness, -plane.rise[1] / steepness]
    const at = moved([0, 0], down, (plane.level - height) / steepness)
    const low = kept(loopsOf(plane), at, down)
    if (low.length > 0) loops.push(low)
    for (const loop of low) {
      for (const [i, a] of loop.entries()) {
        const b = loop[(i + 1) % loop.length]!
        if ([a, b].every((point) => Math.abs(dot(minus(point, at), down)) < SAME)) lines.push([a, b])
      }
    }
  }
  return { loops, lines }
}
