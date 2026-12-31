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
