import type { Point } from '../core/types'
import { heightOn, type BuiltRoof, type Plane, type Surface } from '../roofs'
import { ARC_GAP } from '../roofs/read'
import type { Volume } from './types'

/** A roof and the wall under its curved edge are divided differently, so the wall can come this far past the edge. In metres. */
const PAST = ARC_GAP + 0.001
const NEAR = 1e-6

/** What is just outside a curved edge of a roof, under the plane that ends there. From above, the corners run anticlockwise. */
export interface ArcEdge {
  plane: Plane
  corners: readonly [Point, Point, Point, Point]
}

/** The curved edges where a roof ends without an overhang. */
export function arcEdgesOf({ rings }: BuiltRoof['form'], ceiling: Surface): ArcEdge[] {
  const arcs = rings.flatMap(({ points, sides }) => points.flatMap((from, i) => {
    const isArc = sides[i] === sides[(i + 1) % sides.length] || sides[i] === sides.at(i - 1)
    return isArc ? [[from, points[(i + 1) % points.length]!] as const] : []
  }))
  if (arcs.length === 0) return []
  return ceiling.flatMap((plane) => [plane.polygon.outer, ...plane.polygon.holes].flatMap((ring) => ring.flatMap((from, i): ArcEdge[] => {
    const to = ring[(i + 1) % ring.length]!
    if (!arcs.some(([a, b]) => isOn(from, a, b) && isOn(to, a, b))) return []
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    const [x, y] = [((to[0] - from[0]) * PAST) / length, ((to[1] - from[1]) * PAST) / length]
    return [{ plane, corners: [from, [from[0] + y - x, from[1] - x - y], [to[0] + y + x, to[1] - x + y], to] }]
  })))
}

function isOn([x, y]: Point, [ax, ay]: Point, [bx, by]: Point): boolean {
  const length = Math.hypot(bx - ax, by - ay)
  const along = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length
  const aside = ((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / length
  return Math.abs(aside) < NEAR && along > -NEAR && along < length + NEAR
}

/** Everything above such an edge, up to a height. */
export function aboveArcEdge({ plane, corners }: ArcEdge, height: number): Volume {
  const positions = [...corners.flatMap(([x, y]) => [x, y, heightOn(plane, [x, y])]), ...corners.flatMap(([x, y]) => [x, y, height])]
  const sides = [0, 1, 2, 3].flatMap((i) => {
    const next = (i + 1) % 4
    return [i, next, next + 4, i, next + 4, i + 4]
  })
  return { positions: new Float32Array(positions), indices: new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, ...sides]) }
}
