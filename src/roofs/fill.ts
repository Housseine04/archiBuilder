import type { Point } from '../core/types'
import { signedArea } from '../plan/polygon'
import { cross, distance, minus, SAME } from './net'

/** A corner of the ring that is left, with the triangle that would cut it off. */
interface Corner {
  spot: number
  /** The length of the cut. Infinite when the ring turns the other way there, or not at all. */
  across: number
  /** A point that is in the way. */
  blocker: number | undefined
}

/**
 * Cuts a polygon into triangles that turn anticlockwise, the shortest cut first. The outer ring runs anticlockwise, the holes clockwise.
 * Gives the numbers of the points, in the order in which they come. Every point is used, also in the middle of an edge, so that what is
 * beside can share it.
 */
export function fill(rings: ReadonlyArray<readonly Point[]>): number[] {
  const points = rings.flat()
  const ring = opened(rings, points).map((spot): Corner => ({ spot, across: Infinity, blocker: undefined }))
  const triangleAt = (i: number) => [ring.at(i - 1)!.spot, ring[i]!.spot, ring[(i + 1) % ring.length]!.spot] as const
  const look = (i: number) => {
    const spots = triangleAt(i)
    const [a, b, c] = [points[spots[0]]!, points[spots[1]]!, points[spots[2]]!]
    const sizes = [distance(a, b), distance(b, c), distance(c, a)] as const
    const isConvex = turn(a, b, c) >= SAME * Math.max(...sizes)
    ring[i]!.across = isConvex ? sizes[2] : Infinity
    ring[i]!.blocker = isConvex ? ring.find(({ spot }) => isInside(points[spot]!, [a, b, c], sizes))?.spot : undefined
  }
  const triangles: number[] = []
  for (let i = 0; i < ring.length; i++) look(i)
  while (ring.length > 3) {
    let ear = 0
    let least = Infinity
    for (let i = 0; i < ring.length; i++) {
      if (ring[i]!.across >= least || ring[i]!.blocker !== undefined) continue
      ear = i
      least = ring[i]!.across
    }
    triangles.push(...triangleAt(ear))
    const [{ spot }] = ring.splice(ear, 1) as [Corner]
    const [before, after] = [(ear + ring.length - 1) % ring.length, ear % ring.length]
    for (let i = 0; i < ring.length; i++) if (i === before || i === after || ring[i]!.blocker === spot) look(i)
  }
  return [...triangles, ...ring.map(({ spot }) => spot)]
}

const turn = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])

/** How far a point is on the left of a line. */
const leftBy = (a: Point, b: Point, point: Point) => turn(a, b, point) / distance(a, b)

/** Inside a triangle or on its edges, but not at its corners. `sizes`: the lengths of its edges. */
function isInside(point: Point, [a, b, c]: readonly [Point, Point, Point], sizes: readonly [number, number, number]): boolean {
  return turn(a, b, point) > -SAME * sizes[0] && turn(b, c, point) > -SAME * sizes[1] && turn(c, a, point) > -SAME * sizes[2]
    && distance(point, a) >= SAME && distance(point, b) >= SAME && distance(point, c) >= SAME
}

/** One ring that goes in and out of every hole by the shortest way that crosses nothing. A hole behind another one waits for it. */
function opened(rings: ReadonlyArray<readonly Point[]>, points: readonly Point[]): number[] {
  let start = 0
  const [outer, ...holes] = rings.map((ring) => ring.map(() => start++))
  const ring = [...outer!]
  if (holes.length === 0) return ring
  const edges = rings.flatMap((one) => one.map((point, i) => [point, one[(i + 1) % one.length]!] as const))
  const left = holes.filter((hole) => hole.length > 0)
  while (left.length > 0) {
    let best: { length: number; hole: number[]; from: number; to: number } | undefined
    for (const hole of left) {
      if (best) break
      for (let from = 0; from < ring.length; from++) {
        for (let to = 0; to < hole.length; to++) {
          const [a, b] = [points[ring[from]!]!, points[hole[to]!]!]
          const length = distance(a, b)
          if (best && length >= best.length) continue
          if (!looksInside(points, ring, from, b) || edges.some(([p, q]) => crosses(a, b, p, q))) continue
          best = { length, hole, from, to }
        }
      }
    }
    if (!best) break
    const { hole, from, to } = best
    ring.splice(from + 1, 0, ...hole.slice(to), ...hole.slice(0, to + 1), ring[from]!)
    left.splice(left.indexOf(hole), 1)
  }
  return ring
}

/** Whether a line that leaves a corner of a ring starts on its left. A point that comes twice in the ring has two corners. */
function looksInside(points: readonly Point[], ring: readonly number[], corner: number, to: Point): boolean {
  const [a, b, c] = [points[ring.at(corner - 1)!]!, points[ring[corner]!]!, points[ring[(corner + 1) % ring.length]!]!]
  const [isAfter, isBefore] = [cross(minus(c, b), minus(to, b)) > 0, cross(minus(b, a), minus(to, b)) > 0]
  return cross(minus(b, a), minus(c, b)) > 0 ? isAfter && isBefore : isAfter || isBefore
}

function crosses(a: Point, b: Point, p: Point, q: Point): boolean {
  const isApart = (one: number, other: number) => (one > SAME && other > SAME) || (one < -SAME && other < -SAME)
  if (isApart(leftBy(a, b, p), leftBy(a, b, q)) || isApart(leftBy(p, q, a), leftBy(p, q, b))) return false
  return ![p, q].some((point) => distance(point, a) < SAME || distance(point, b) < SAME)
}

/** A polygon in space, flat or nearly, with its points anticlockwise as one looks at the side to which its triangles face. */
export function fillSpace(points: ReadonlyArray<readonly [number, number, number]>): number[] {
  const normal = [0, 0, 0]
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length]!
    normal[0]! += (a[1] - b[1]) * (a[2] + b[2])
    normal[1]! += (a[2] - b[2]) * (a[0] + b[0])
    normal[2]! += (a[0] - b[0]) * (a[1] + b[1])
  }
  const [x, y, z] = normal as [number, number, number]
  const size = Math.hypot(x, y, z)
  // Two directions at right angles in the plane of the polygon.
  const flat = Math.hypot(x, y)
  const u = flat < 1e-6 * size ? [1, 0, 0] : [-y / flat, x / flat, 0]
  const v = [(y * u[2]! - z * u[1]!) / size, (z * u[0]! - x * u[2]!) / size, (x * u[1]! - y * u[0]!) / size]
  const seen = points.map((point): Point => [u[0]! * point[0] + u[1]! * point[1], v[0]! * point[0] + v[1]! * point[1] + v[2]! * point[2]])
  return fill([signedArea(seen) >= 0 ? seen : seen.toReversed()])
}
