import type { Point } from '../core/types'
import { signedArea } from '../plan/polygon'
import { cross, distance, minus, SAME } from './net'

/**
 * Cuts a polygon into triangles that turn anticlockwise. The outer ring runs anticlockwise, the holes clockwise. Gives the numbers
 * of the points, in the order in which they come. Every point is used, also in the middle of an edge, so that what is beside can share it.
 */
export function fill(rings: ReadonlyArray<readonly Point[]>): number[] {
  const points = rings.flat()
  let ring = opened(rings, points)
  const triangles: number[] = []
  while (ring.length > 3) {
    const ear = bestEar(points, ring)
    triangles.push(ring.at(ear - 1)!, ring[ear]!, ring[(ear + 1) % ring.length]!)
    ring = ring.toSpliced(ear, 1)
  }
  return [...triangles, ...ring]
}

const turn = (a: Point, b: Point, c: Point) => cross(minus(b, a), minus(c, b))

function bestEar(points: readonly Point[], ring: readonly number[]): number {
  let best = 0
  let least = Infinity
  for (let i = 0; i < ring.length; i++) {
    const [a, b, c] = [points[ring.at(i - 1)!]!, points[ring[i]!]!, points[ring[(i + 1) % ring.length]!]!]
    const across = distance(a, c)
    if (across >= least || turn(a, b, c) < SAME * Math.max(across, distance(a, b), distance(b, c))) continue
    if (ring.some((number) => isInside(points[number]!, a, b, c))) continue
    least = across
    best = i
  }
  return best
}

/** Inside a triangle or on its edges, but not at its corners. */
function isInside(point: Point, a: Point, b: Point, c: Point): boolean {
  if (distance(point, a) < SAME || distance(point, b) < SAME || distance(point, c) < SAME) return false
  return ([[a, b], [b, c], [c, a]] as const).every(([p, q]) => cross(minus(q, p), minus(point, p)) > -SAME * distance(p, q))
}

/** One ring that goes in and out of every hole by the shortest way that crosses nothing. */
function opened(rings: ReadonlyArray<readonly Point[]>, points: readonly Point[]): number[] {
  let start = 0
  const [outer, ...holes] = rings.map((ring) => ring.map(() => start++))
  const ring = [...outer!]
  const edges = rings.flatMap((one) => one.map((point, i) => [point, one[(i + 1) % one.length]!] as const))
  const left = holes.filter((hole) => hole.length > 0)
  while (left.length > 0) {
    let best: { length: number; hole: number[]; from: number; to: number } | undefined
    for (const hole of left) {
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
  const side = (from: Point, to: Point, point: Point) => {
    const away = cross(minus(to, from), minus(point, from)) / distance(from, to)
    return Math.abs(away) < SAME ? 0 : Math.sign(away)
  }
  const isEnd = (point: Point) => distance(point, a) < SAME || distance(point, b) < SAME
  if (isEnd(p) || isEnd(q)) return false
  return side(a, b, p) * side(a, b, q) <= 0 && side(p, q, a) * side(p, q, b) <= 0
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
