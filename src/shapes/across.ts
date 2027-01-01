import { arcSteps, pointAt, segmentsOf } from '../core/path'
import { cornersOf, type Corner, type Flight } from '../core/stairs'
import type { Path, Point } from '../core/types'
import type { Polygon } from '../plan'
import { ribbon } from './ribbon'

/** The lines across a stair, which its steps follow, and so does a railing on them. */
export interface Across {
  length: number
  /** The distances where the outside edge turns. */
  corners: number[]
  /** The two ends of a line across the stair, at a distance along its centre. */
  at(distance: number): [left: Point, right: Point]
  /** Where a place is along its centre, and how far outside its edges. `before` and `after`: how far its first and its last part go on. */
  find(place: Point, { before, after, within }: { before: number; after: number; within: number }): { distance: number; gap: number }[]
}

/** Two places closer than this are one, in metres. */
const SAME = 1e-6
/** How far the steps of a stair without landings may be from a curve that they follow, in metres. With landings they are as near as these. */
const ARC_GAP = 0.003
/** A point this near the line between its neighbours only describes a curve, that can do without it. In metres. */
const SPARE = 0.005

/** Null when the stair turns so sharply that its inside edge would cross itself. */
function acrossOf(points: readonly Point[], half: number): Across | null {
  let length = 0
  const parts = points.slice(1).map((to, i) => {
    const from = points[i]!
    const own = Math.hypot(to[0] - from[0], to[1] - from[1])
    const start = length
    length += own
    return { from, start, length: own, direction: [(to[0] - from[0]) / own, (to[1] - from[1]) / own] as Point }
  })
  const turns = parts.slice(1).map((next, i) => {
    const { direction: [ax, ay] } = parts[i]!
    const [bx, by] = next.direction
    const [turn, along] = [ax * by - ay * bx, ax * bx + ay * by]
    const side = Math.sign(turn)
    // The lines across the stair turn around the inside corner, from this far before the corner to as far after it.
    const reach = along < -0.999 ? Infinity : half * Math.abs(turn) / (1 + along)
    const inside: Point = [next.from[0] - ax * reach - ay * half * side, next.from[1] - ay * reach + ax * half * side]
    return { at: next.start, reach, side, inside }
  })
  if (parts.length === 0) return null
  const tight = parts.findIndex(({ length }, i) => (turns[i - 1]?.reach ?? 0) + (turns[i]?.reach ?? 0) > length + SAME)
  if (tight >= 0) {
    // Where a flight starts or ends just beside a point of a curve, that point is left out.
    const spare = [tight, tight + 1].find((i) => i > 0 && i < points.length - 1 && besideLine(points[i]!, points[i - 1]!, points[i + 1]!) < SPARE)
    return spare === undefined ? null : acrossOf(points.toSpliced(spare, 1), half)
  }

  const centre = (distance: number): { at: Point; direction: Point } => {
    const { from, start, direction } = parts.findLast(({ start }) => start <= distance) ?? parts[0]!
    return { at: [from[0] + direction[0] * (distance - start), from[1] + direction[1] * (distance - start)], direction }
  }
  /** The triangles in which the lines turn: from an inside corner to a part of the centre line. */
  const fans = turns.filter(({ reach }) => reach > SAME).flatMap(({ at, reach, inside }) => [at - reach, at].map((first) => {
    const [a, b] = [centre(first).at, centre(first + reach).at]
    return { inside, first, reach, a: [a[0] - inside[0], a[1] - inside[1]] as Point, along: [b[0] - a[0], b[1] - a[1]] as Point }
  }))
  return {
    length,
    corners: turns.filter(({ side }) => side !== 0).map(({ at }) => at),
    at(distance) {
      const { at: [x, y], direction: [dx, dy] } = centre(distance)
      const turn = turns.find(({ at, reach }) => Math.abs(at - distance) < reach)
      if (!turn) return [[x - dy * half, y + dx * half], [x + dy * half, y - dx * half]]
      const { inside } = turn
      const outside: Point = [2 * x - inside[0], 2 * y - inside[1]]
      return turn.side > 0 ? [inside, outside] : [outside, inside]
    },
    find([x, y], { before, after, within }) {
      const found: { distance: number; gap: number }[] = []
      for (const [i, { from, start, length: own, direction: [dx, dy] }] of parts.entries()) {
        const beside = Math.abs((y - from[1]) * dx - (x - from[0]) * dy) - half
        if (beside > within) continue
        const along = (x - from[0]) * dx + (y - from[1]) * dy
        const [low, high] = [turns[i - 1]?.reach ?? -before, own - (turns[i]?.reach ?? 0)]
        if (along < low - SAME || along > high + (i === parts.length - 1 ? after : 0) + SAME) continue
        found.push({ distance: start + Math.min(along, high), gap: Math.max(0, beside, along - high) })
      }
      for (const { inside, first, reach, a: [ax, ay], along: [ex, ey] } of fans) {
        const [vx, vy] = [x - inside[0], y - inside[1]]
        const cross = vx * ey - vy * ex
        const [reached, t] = [(ax * ey - ay * ex) / cross, (ax * vy - ay * vx) / cross]
        if (!(reached > 0 && t > -SAME && t < 1 + SAME)) continue
        // The centre of a line across is halfway between the inside corner and the outside edge.
        const gap = Math.max(0, Math.hypot(vx, vy) * (1 - 2 * reached))
        if (gap <= within) found.push({ distance: first + t * reach, gap })
      }
      return found
    },
  }
}

function besideLine([x, y]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const [dx, dy] = [bx - ax, by - ay]
  return Math.abs((x - ax) * dy - (y - ay) * dx) / Math.hypot(dx, dy)
}

/** The centre line between two distances, with straight parts instead of its curves. */
function centreOf(path: Path, from: number, to: number, gap: number | undefined): Point[] {
  let start = 0
  const stops = segmentsOf(path, false).flatMap(({ length, arc }) => {
    const begin = start
    start += length
    const steps = arc ? arcSteps(arc.sweep, arc.radius, gap) : 1
    return Array.from({ length: steps }, (_, k) => begin + (length * (k + 1)) / steps)
  })
  return [from, ...stops.filter((at) => at > from + SAME && at < to - SAME), to].map((at) => pointAt(path, at).at)
}

/**
 * The lines across a flight. They go on over the landing after it up to its first corner, as the waist below it does. `gap`: how far
 * they may be from a curve that the stair follows.
 */
export function acrossFlight(path: Path, half: number, flights: readonly Flight[], i: number, gap = flights.length === 1 ? ARC_GAP : undefined): Across | null {
  const { from, to } = flights[i]!
  const [corner, landing] = [cornersOf(path).find(({ at }) => at > to)?.at ?? Infinity, flights[i + 1]?.from ?? to]
  return acrossOf(centreOf(path, from, Math.min(corner, landing), gap), half)
}

/** The landing between two flights, and its corners. */
export function landingOf(path: Path, half: number, before: Flight, after: Flight): { corners: Corner[]; polygons: Polygon[] } {
  const corners = cornersOf(path).filter(({ at }) => at > before.to && at < after.from)
  const places = [before.to, ...corners.map(({ at }) => at), after.from]
  // One part around each corner: a band that turned twice could cross itself.
  const polygons = places.slice(0, Math.max(1, corners.length)).flatMap((start, i) => ribbon(path, start, places[i + 2] ?? after.from, half, -half) ?? [])
  return { corners, polygons }
}
