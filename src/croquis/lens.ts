import type { Point } from '../core/types'
import { cutBy } from './cut'
import type { SeenLine, View } from './scene'

/** A circle, in metres of the picture. What is around the building is only drawn inside it. */
export interface Lens {
  middle: Point
  radius: number
}

/** Surfaces are cut by this many straight sides: a circle for the eye. */
const SIDES = 64

const isIn = ({ middle: [x, y], radius }: Lens) => (at: Point) => Math.hypot(at[0] - x, at[1] - y) <= radius

/** The part of a straight line that is inside, or null. */
export function inLens({ middle: [x, y], radius }: Lens, a: Point, b: Point): [Point, Point] | null {
  const [dx, dy, px, py] = [b[0] - a[0], b[1] - a[1], a[0] - x, a[1] - y]
  const length = dx * dx + dy * dy
  const middle = -(px * dx + py * dy) / length
  const half = Math.sqrt(middle * middle - (px * px + py * py - radius * radius) / length)
  const [from, to] = [Math.max(0, middle - half), Math.min(1, middle + half)]
  const at = (t: number): Point => [a[0] + dx * t, a[1] + dy * t]
  return from < to ? [at(from), at(to)] : null
}

/** What is seen through the circle. */
export function seenThrough(lens: Lens, view: View): View {
  const isInside = isIn(lens)
  const lines = view.lines.flatMap((line): SeenLine[] => (line.points.every(isInside) ? [line] : line.points.slice(1).flatMap((to, i) => {
    const points = inLens(lens, line.points[i]!, to)
    return points ? [{ ...line, points }] : []
  })))
  const sides = Array.from({ length: SIDES }, (_, i): Point => [Math.cos((2 * Math.PI * i) / SIDES), Math.sin((2 * Math.PI * i) / SIDES)])
  const cut = (ring: Point[]) => sides.reduce<Point[]>((left, [dx, dy]) => cutBy(left, ([x, y]) => lens.radius - (x - lens.middle[0]) * dx - (y - lens.middle[1]) * dy), ring)
  const planes = view.planes.map(({ plane, rings }) => ({ plane, rings: rings.map((ring) => (ring.every(isInside) ? ring : cut(ring))).filter((ring) => ring.length > 2) }))
  return { ...view, lines, planes }
}
