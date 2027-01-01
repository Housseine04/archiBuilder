import type { Point } from '../core/types'
import type { Polygon } from '../plan/polygon'
import { FAR } from './constants'
import { heightOn, planeOf } from './plane'
import { triangulate } from './triangles'
import type { Place, Surface } from './types'

/** Places closer than this along a line are one, in metres. */
const SAME = 1e-7
/** Largest turn between two sides of the flat part around a corner. */
const FAN = Math.PI / 4

/** The land through the given places, with the given lines as edges. Beyond them it keeps the height of the nearest one. */
export function surfaceThrough(places: readonly Place[], lines: ReadonlyArray<readonly [number, number]>, outline: Polygon): Surface {
  const { triangles, hull } = triangulate(places.map(([x, y]): Point => [x, y]), lines)
  const points = [...places]
  const all = [...triangles]
  const far = reachOf([...places.map(([x, y]): Point => [x, y]), ...outline.outer])
  const beyond = (corner: number, angle: number) => {
    const [x, y, z] = places[corner]!
    return points.push([x + Math.cos(angle) * far, y + Math.sin(angle) * far, z]) - 1
  }

  const sides = hull.length < 2 ? [] : hull.map((a, i) => {
    const b = hull[(i + 1) % hull.length]!
    const [[ax, ay], [bx, by]] = [places[a]!, places[b]!]
    return { a, b, out: Math.atan2(ax - bx, by - ay) }
  })
  /** From the angle where one side leaves a corner to the angle where the next one starts. */
  const fan = (corner: number, from: number, turn: number): [first: number, last: number] => {
    const steps = Math.max(1, Math.ceil(turn / FAN - 1e-9))
    const ends = Array.from({ length: steps + 1 }, (_, i) => (i === steps && turn === 2 * Math.PI ? -1 : beyond(corner, from + (turn * i) / steps)))
    if (ends.at(-1) === -1) ends[steps] = ends[0]!
    for (let i = 1; i <= steps; i++) all.push([corner, ends[i - 1]!, ends[i]!])
    return [ends[0]!, ends.at(-1)!]
  }
  if (sides.length === 0) fan(hull[0]!, 0, 2 * Math.PI)
  const fans = sides.map(({ a, out }, i) => {
    const before = sides.at(i - 1)!.out
    const turn = (out - before + 4 * Math.PI) % (2 * Math.PI)
    // Two sides on one line share the same end.
    if (turn < 1e-9 || turn > 2 * Math.PI - 1e-9) {
      const end = beyond(a, out)
      return [end, end] as const
    }
    return fan(a, before, turn)
  })
  sides.forEach(({ a, b }, i) => {
    const [start, end] = [fans[i]![1], fans[(i + 1) % fans.length]![0]]
    all.push([a, start, end], [a, end, b])
  })
  return { points, triangles: all, given: triangles.length }
}

/** Further than every place and than the ground is shown, on every side. */
function reachOf(points: readonly Point[]): number {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]
  return 2 * Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) + FAR
}

/** The height of the land at a place. Undefined beyond the last triangles. */
export function landAt({ points, triangles }: { points: readonly Place[]; triangles: Surface['triangles'] }, [x, y]: Point): number | undefined {
  for (const [a, b, c] of triangles) {
    const corners = [points[a]!, points[b]!, points[c]!] as const
    const isInside = corners.every(([ax, ay], i) => {
      const [bx, by] = corners[(i + 1) % 3]!
      return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= -SAME
    })
    const plane = isInside && planeOf(...corners)
    if (plane) return heightOn(plane, [x, y])
  }
  return undefined
}

/** A part of the land along a line, with an even slope. */
export interface Stretch {
  /** Distances from the start of the line, and the heights there. */
  from: readonly [distance: number, height: number]
  to: readonly [distance: number, height: number]
  isGiven: boolean
}

/** The height of the land along a straight line in plan. */
export function landAlong({ points, triangles, given }: Surface, from: Point, to: Point): Stretch[] {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  const [dx, dy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
  const found = triangles.flatMap(([a, b, c], i) => {
    const corners = [points[a]!, points[b]!, points[c]!] as const
    const inside = spanIn(corners, from, [dx, dy], length)
    const plane = inside && planeOf(...corners)
    return inside && plane ? [{ inside, plane, isGiven: i < given }] : []
  }).sort((one, other) => one.inside[0] - other.inside[0] || one.inside[1] - other.inside[1])
  const stretches: Stretch[] = []
  let reached = 0
  for (const { inside: [start, end], plane, isGiven } of found) {
    if (end - Math.max(start, reached) < SAME) continue
    const at = (distance: number) => [distance, heightOn(plane, [from[0] + dx * distance, from[1] + dy * distance])] as const
    stretches.push({ from: at(Math.max(start, reached)), to: at(end), isGiven })
    reached = end
  }
  return stretches
}

/** Where a line goes through a convex ring that turns anticlockwise, its edges included. */
export function spanIn(ring: ReadonlyArray<Place | Point>, [x, y]: Point, [dx, dy]: Point, length: number): [number, number] | null {
  let [start, end] = [0, length]
  for (let i = 0; i < ring.length; i++) {
    const [[ax, ay], [bx, by]] = [ring[i]!, ring[(i + 1) % ring.length]!]
    const size = Math.hypot(bx - ax, by - ay)
    const gap = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / size
    const gain = ((bx - ax) * dy - (by - ay) * dx) / size
    if (Math.abs(gain) < 1e-12) {
      if (gap < -SAME) return null
    } else if (gain > 0) start = Math.max(start, -gap / gain)
    else end = Math.min(end, -gap / gain)
  }
  return end - start > SAME ? [start, end] : null
}

export const highestOf = (surface: Surface) => surface.points.reduce((most, [, , z]) => Math.max(most, z), -Infinity)
export const lowestOf = (surface: Surface) => surface.points.reduce((least, [, , z]) => Math.min(least, z), Infinity)
