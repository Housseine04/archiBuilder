import type { Point } from '../core/types'

/** `outer` runs anticlockwise, `holes` run clockwise. No ring repeats its first point. */
export interface Polygon {
  outer: Point[]
  holes: Point[][]
}

export interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** Positive when the ring runs anticlockwise. */
export function signedArea(ring: readonly Point[]): number {
  const origin = ring[0]
  if (!origin) return 0
  let twice = 0
  for (let i = 1; i < ring.length - 1; i++) {
    const a = ring[i]!
    const b = ring[i + 1]!
    twice += (a[0] - origin[0]) * (b[1] - origin[1]) - (b[0] - origin[0]) * (a[1] - origin[1])
  }
  return twice / 2
}

/** In square metres, holes deducted. */
export function area(polygon: Polygon): number {
  return polygon.holes.reduce((rest, hole) => rest - Math.abs(signedArea(hole)), Math.abs(signedArea(polygon.outer)))
}

export function boxOf(points: readonly Point[]): Box {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const [x, y] of points) {
    if (x < box.minX) box.minX = x
    if (x > box.maxX) box.maxX = x
    if (y < box.minY) box.minY = y
    if (y > box.maxY) box.maxY = y
  }
  return box
}

/** Whether two polygons have the same points in the same order. */
export const isSame = (a: Polygon, b: Polygon): boolean =>
  a === b || (isSameRing(a.outer, b.outer) && a.holes.length === b.holes.length && a.holes.every((hole, i) => isSameRing(hole, b.holes[i]!)))

const isSameRing = (a: readonly Point[], b: readonly Point[]) => a.length === b.length && a.every(([x, y], i) => x === b[i]![0] && y === b[i]![1])

export function boxesMeet(a: Box, b: Box, margin = 0): boolean {
  return (
    a.minX <= b.maxX + margin && b.minX <= a.maxX + margin && a.minY <= b.maxY + margin && b.minY <= a.maxY + margin
  )
}

export const isInBox = ({ minX, minY, maxX, maxY }: Box, [x, y]: Point, margin = 0): boolean =>
  x >= minX - margin && x <= maxX + margin && y >= minY - margin && y <= maxY + margin

function inRing(ring: readonly Point[], x: number, y: number): boolean {
  let inside = false
  let a = ring[ring.length - 1]!
  for (const b of ring) {
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside
    a = b
  }
  return inside
}

export function gapToRing(ring: readonly Point[], x: number, y: number): number {
  let least = Infinity
  let a = ring[ring.length - 1]!
  for (const b of ring) {
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const along = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)
    const t = along < 0 ? 0 : along > 1 ? 1 : along
    const gap = Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t)
    if (gap < least) least = gap
    a = b
  }
  return least
}

/** Whether a point is inside. A positive margin also accepts points that close to the edge, a negative one refuses them. */
export function contains(polygon: Polygon, [x, y]: Point, margin = 0): boolean {
  let inside = inRing(polygon.outer, x, y)
  for (const hole of polygon.holes) if (inRing(hole, x, y)) inside = false
  if (margin === 0 || inside === margin > 0) return inside
  const near = [polygon.outer, ...polygon.holes].some((ring) => gapToRing(ring, x, y) <= Math.abs(margin))
  return near ? margin > 0 : inside
}

/**
 * Removes the points that lie on the straight line between their neighbours, and rounds the others to a nanometre,
 * so that walls that share a corner give exactly the same numbers.
 */
export function tidy(ring: readonly Point[]): Point[] {
  const kept: Point[] = []
  for (let i = 0; i < ring.length; i++) {
    const before = kept.at(-1) ?? ring[ring.length - 1]!
    const at = ring[i]!
    const after = ring[i + 1] ?? kept[0] ?? ring[0]!
    const dx = after[0] - before[0]
    const dy = after[1] - before[1]
    const twice = Math.abs((at[0] - before[0]) * dy - (at[1] - before[1]) * dx)
    const between = (at[0] - before[0]) * (after[0] - at[0]) + (at[1] - before[1]) * (after[1] - at[1]) > 0
    if (!between || twice > 1e-7 * Math.hypot(dx, dy)) kept.push([round(at[0]), round(at[1])])
  }
  return kept
}

/** Adding 0 turns -0 into 0. */
const round = (value: number) => Math.round(value * 1e9) / 1e9 + 0

/** How many times the step can be repeated from a point before it meets the edge of a polygon. */
export function distanceTo(polygon: Polygon, [x, y]: Point, [dx, dy]: Point): number {
  let least = Infinity
  for (const ring of [polygon.outer, ...polygon.holes]) {
    let a = ring[ring.length - 1]!
    for (const b of ring) {
      const ex = b[0] - a[0]
      const ey = b[1] - a[1]
      const across = dx * ey - dy * ex
      if (across !== 0) {
        const t = ((a[0] - x) * ey - (a[1] - y) * ex) / across
        const s = ((a[0] - x) * dy - (a[1] - y) * dx) / across
        if (t > -1e-6 && t < least && s >= -1e-9 && s <= 1 + 1e-9) least = Math.max(0, t)
      }
      a = b
    }
  }
  return least
}

/** The longest stretch of a straight line inside a polygon, between two distances from a point. */
export function longestInside(polygon: Polygon, [x, y]: Point, [dx, dy]: Point, from: number, to: number): [from: number, to: number] | undefined {
  const cuts = [from, to]
  for (const ring of [polygon.outer, ...polygon.holes]) {
    let a = ring[ring.length - 1]!
    for (const b of ring) {
      const p = (a[0] - x) * dy - (a[1] - y) * dx
      const q = (b[0] - x) * dy - (b[1] - y) * dx
      if (p > 0 !== q > 0) {
        const t = p / (p - q)
        const at = (a[0] + (b[0] - a[0]) * t - x) * dx + (a[1] + (b[1] - a[1]) * t - y) * dy
        if (at > from && at < to) cuts.push(at)
      }
      a = b
    }
  }
  cuts.sort((a, b) => a - b)
  let best: [number, number] | undefined
  for (let i = 1; i < cuts.length; i++) {
    const [start, end] = [cuts[i - 1]!, cuts[i]!]
    if (end - start < 1e-7 || (best && end - start <= best[1] - best[0])) continue
    const middle = (start + end) / 2
    if (contains(polygon, [x + dx * middle, y + dy * middle])) best = [start, end]
  }
  return best
}

/** The start of a line, up to the place where it leaves the polygon. */
export function untilEdge(polygon: Polygon, line: Point[]): Point[] {
  const kept = [line[0]!]
  for (let i = 1; i < line.length; i++) {
    const from = line[i - 1]!
    const to = line[i]!
    const step: Point = [to[0] - from[0], to[1] - from[1]]
    const t = distanceTo(polygon, from, step)
    if (t < 1) return [...kept, [from[0] + step[0] * t, from[1] + step[1] * t]]
    kept.push(to)
  }
  return kept
}
