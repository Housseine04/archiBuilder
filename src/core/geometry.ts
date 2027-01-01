import type { Path, Point } from './types'

export interface Segment {
  from: Point
  to: Point
  bulge: number
}

export function segmentsOf(path: Path, closed: boolean): Segment[] {
  const { points, bulges } = path
  const segments: Segment[] = []
  for (let i = 0; i < points.length; i++) {
    const from = points[i]
    const to = points[i + 1] ?? (closed ? points[0] : undefined)
    if (from && to) segments.push({ from, to, bulge: bulges?.[i] ?? 0 })
  }
  return segments
}

const chordOf = ({ from, to }: Segment) => Math.hypot(to[0] - from[0], to[1] - from[1])

/** How far a curved segment goes from its chord. */
export const rise = (segment: Segment) => (Math.abs(segment.bulge) * chordOf(segment)) / 2

/** The distance from a point to a path. For a curve, never more than the real distance. */
export function distanceTo(path: Path, [x, y]: Point): number {
  let least = Infinity
  for (const segment of segmentsOf(path, false)) {
    const { from, to } = segment
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
    const along = Math.min(1, Math.max(0, ((x - from[0]) * dx + (y - from[1]) * dy) / (dx * dx + dy * dy)))
    least = Math.min(least, Math.hypot(from[0] + along * dx - x, from[1] + along * dy - y) - rise(segment))
  }
  return Math.max(0, least)
}

/** The true length of an open path, arcs included. */
export function lengthOf(path: Path): number {
  let total = 0
  for (const segment of segmentsOf(path, false)) {
    const chord = chordOf(segment)
    const b = Math.abs(segment.bulge)
    // Arc of angle 4·atan(b) and radius chord·(1 + b²) / 4b.
    total += b === 0 ? chord : (Math.atan(b) * chord * (1 + b * b)) / b
  }
  return total
}

/** The area inside a closed path, arcs included. Negative when it runs clockwise. */
export function areaOf(path: Path): number {
  const [origin = [0, 0]] = path.points
  return segmentsOf(path, true).reduce((total, { from, to, bulge }) => {
    const triangle = ((from[0] - origin[0]) * (to[1] - origin[1]) - (to[0] - origin[0]) * (from[1] - origin[1])) / 2
    if (bulge === 0) return total + triangle
    // The arc swells to the left, which is towards the inside of a path that runs anticlockwise.
    const angle = 4 * Math.atan(bulge)
    const radius = (Math.hypot(to[0] - from[0], to[1] - from[1]) * (1 + bulge * bulge)) / (4 * bulge)
    return total + triangle - (radius * radius * (angle - Math.sin(angle))) / 2
  }, 0)
}

type Side = Pick<Segment, 'from' | 'to'>

const sideOf = ({ from, to }: Side, [x, y]: Point) => {
  const gap = ((to[0] - from[0]) * (y - from[1]) - (to[1] - from[1]) * (x - from[0])) / Math.hypot(to[0] - from[0], to[1] - from[1])
  return Math.abs(gap) < 1e-4 ? 0 : Math.sign(gap)
}

/** Whether two straight sides cross. Sides that only touch do not. */
export const sidesCross = (a: Side, b: Side): boolean => sideOf(a, b.from) * sideOf(a, b.to) < 0 && sideOf(b, a.from) * sideOf(b, a.to) < 0

/** Whether two straight sides of a closed path cross. */
export function crossesItself(path: Path): boolean {
  const sides = segmentsOf(path, true).filter(({ bulge }) => bulge === 0)
  return sides.some((a, i) => sides.slice(i + 1).some((b) => sidesCross(a, b)))
}
