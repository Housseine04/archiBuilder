import type { Id, Point } from '../core/types'
import { boxesMeet, boxOf, contains, longestInside, type Polygon } from './polygon'

/** Joined walls touch. They share a place only when one enters the other by more than this. */
const DEPTH = 0.002

/** The pairs of walls that pass through each other. A wall that only ends against another one does not. */
export function crossingsOf(walls: readonly { id: Id; outline: Polygon }[]): [Id, Id][] {
  const placed = walls.map(({ id, outline }) => ({ id, outline, box: boxOf(outline.outer) }))
  return placed.flatMap((a, i) => placed.slice(i + 1).flatMap((b): [Id, Id][] =>
    boxesMeet(a.box, b.box, -DEPTH) && (enters(a.outline, b.outline) || enters(b.outline, a.outline)) ? [[a.id, b.id]] : []))
}

/** Whether an edge of a polygon passes inside another one. */
function enters(polygon: Polygon, other: Polygon): boolean {
  return [polygon.outer, ...polygon.holes].some((ring) => ring.some((to, i) => {
    const from = ring[(i || ring.length) - 1]!
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    const direction: Point = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
    const inside = longestInside(other, from, direction, 0, length)
    if (!inside) return false
    const middle = (inside[0] + inside[1]) / 2
    return contains(other, [from[0] + direction[0] * middle, from[1] + direction[1] * middle], -DEPTH)
  }))
}
