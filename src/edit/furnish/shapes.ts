import type { Point } from '../../core/types'
import { contains, type Polygon } from '../../plan/polygon'
import { turned } from '../plane'

/** A convex shape on the floor, anticlockwise. */
export type Shape = readonly Point[]

/** In metres: shapes that only touch do not overlap. */
const TOUCH = 1e-4

/** A rectangle around its middle. At 0 degrees its width is along x. */
export const rectangle = (at: Point, width: number, depth: number, rotation: number): Shape =>
  ([[-width, -depth], [width, -depth], [width, depth], [-width, depth]] as const).map(([x, y]) => turned([at[0] + x / 2, at[1] + y / 2], at, rotation))

export function middle(shape: Shape): Point {
  let [x, y] = [0, 0]
  for (const [ax, ay] of shape) {
    x += ax
    y += ay
  }
  return [x / shape.length, y / shape.length]
}

/** How far a point is to the left of a side of the shape. Inside, it is to the left of all. Thousands of places are tried, so nothing is allocated here. */
function inwards(shape: Shape, side: number, x: number, y: number): number {
  const a = shape[side]!
  const b = shape[side + 1 === shape.length ? 0 : side + 1]!
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  return (dx * (y - a[1]) - dy * (x - a[0])) / Math.sqrt(dx * dx + dy * dy)
}

export function holds(shape: Shape, x: number, y: number): boolean {
  for (let side = 0; side < shape.length; side++) if (inwards(shape, side, x, y) <= TOUCH) return false
  return true
}

/** Whether all of `other` is on the outer side of one of the sides. */
function isApart(shape: Shape, other: Shape): boolean {
  next: for (let side = 0; side < shape.length; side++) {
    for (let i = 0; i < other.length; i++) if (inwards(shape, side, other[i]![0], other[i]![1]) > TOUCH) continue next
    return true
  }
  return false
}

/** Whether two shapes share more than an edge. */
export const overlap = (a: Shape, b: Shape): boolean => !isApart(a, b) && !isApart(b, a)

/** Whether a part of the segment is inside the shape. */
function passes(a: Point, b: Point, shape: Shape): boolean {
  let start = 0
  let end = 1
  for (let side = 0; side < shape.length; side++) {
    const p = inwards(shape, side, a[0], a[1]) - TOUCH
    const q = inwards(shape, side, b[0], b[1]) - TOUCH
    if (p <= 0 && q <= 0) return false
    if (p < 0) start = Math.max(start, p / (p - q))
    else if (q < 0) end = Math.min(end, p / (p - q))
  }
  return end - start > 1e-9
}

function isCrossed({ outer, holes }: Polygon, shape: Shape): boolean {
  const crosses = (ring: readonly Point[]) => ring.some((from, i) => passes(from, ring[i + 1 === ring.length ? 0 : i + 1]!, shape))
  return crosses(outer) || holes.some(crosses)
}

/** Whether a shape lies entirely in a polygon. */
export const isInside = (polygon: Polygon, shape: Shape): boolean => contains(polygon, middle(shape)) && !isCrossed(polygon, shape)

/** Whether a shape covers a part of a polygon. */
export const isOn = (polygon: Polygon, shape: Shape): boolean =>
  isCrossed(polygon, shape) || contains(polygon, middle(shape)) || holds(shape, ...polygon.outer[0]!)

/** From a point to a shape: 0 inside. */
export function distance(x: number, y: number, shape: Shape): number {
  let isIn = true
  let least = Infinity
  for (let side = 0; side < shape.length; side++) {
    if (isIn && inwards(shape, side, x, y) < 0) isIn = false
    const a = shape[side]!
    const b = shape[side + 1 === shape.length ? 0 : side + 1]!
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)))
    const [ex, ey] = [x - a[0] - dx * t, y - a[1] - dy * t]
    least = Math.min(least, ex * ex + ey * ey)
  }
  return isIn ? 0 : Math.sqrt(least)
}
