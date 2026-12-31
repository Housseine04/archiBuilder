import { segmentsOf as sidesOf } from './geometry'
import type { Path, Point } from './types'

/** Largest gap between an arc and the short segments that replace it, in metres. Drawing precision, not a building value. */
const ARC_GAP = 0.0005
const SAME_POINT = 1e-9

interface Arc {
  centre: Point
  radius: number
  /** Angle of the starting point seen from the centre, in radians. */
  start: number
  /** Angle travelled, in radians, positive anticlockwise. */
  sweep: number
}

export interface Segment {
  from: Point
  to: Point
  length: number
  arc?: Arc
}

export function segmentsOf(path: Path, closed: boolean): Segment[] {
  const segments: Segment[] = []
  for (const { from, to, bulge } of sidesOf(path, closed)) {
    const dx = to[0] - from[0]
    const dy = to[1] - from[1]
    const chord = Math.hypot(dx, dy)
    if (chord < SAME_POINT) continue
    if (Math.abs(bulge) < 1e-9) {
      segments.push({ from, to, length: chord })
      continue
    }
    // The arc swells to the left of the chord when the bulge is positive, so it is travelled clockwise.
    const radius = (chord * (1 + bulge * bulge)) / (4 * Math.abs(bulge))
    const shift = (bulge * bulge - 1) / (4 * bulge)
    const centre: Point = [(from[0] + to[0]) / 2 - dy * shift, (from[1] + to[1]) / 2 + dx * shift]
    const sweep = -4 * Math.atan(bulge)
    const start = Math.atan2(from[1] - centre[1], from[0] - centre[0])
    segments.push({ from, to, length: radius * Math.abs(sweep), arc: { centre, radius, start, sweep } })
  }
  return segments
}

/** How many equal steps replace an arc seen at the given radius. */
export function arcSteps(sweep: number, radius: number, gap = ARC_GAP): number {
  const step = Math.min(Math.PI / 8, 2 * Math.acos(Math.max(0, 1 - gap / radius)))
  return Math.max(2, Math.ceil(Math.abs(sweep) / step - 1e-9))
}

/**
 * The points of a path, with arcs replaced by short segments whose ends lie on the arc.
 * A closed path does not repeat its first point. A positive bulge swells to the left of the direction of travel.
 */
export function flatten(path: Path, closed: boolean, tolerance?: number): Point[] {
  const segments = segmentsOf(path, closed)
  const points: Point[] = []
  for (const { from, arc } of segments) {
    points.push(from)
    if (!arc) continue
    const steps = arcSteps(arc.sweep, arc.radius, tolerance)
    for (let k = 1; k < steps; k++) {
      const angle = arc.start + (arc.sweep * k) / steps
      points.push([arc.centre[0] + arc.radius * Math.cos(angle), arc.centre[1] + arc.radius * Math.sin(angle)])
    }
  }
  const last = segments.at(-1)
  if (last && !closed) points.push(last.to)
  return points.length > 0 ? points : path.points.slice(0, 1)
}

/**
 * The point at a distance along an open path, and the direction of travel there (length 1).
 * Before the start or after the end, the nearest end is returned. A path without length has the direction [0, 0].
 */
export function pointAt(path: Path, distance: number): { at: Point; direction: Point } {
  const segments = segmentsOf(path, false)
  let rest = Math.max(0, distance)
  for (const [i, segment] of segments.entries()) {
    if (rest > segment.length && i < segments.length - 1) {
      rest -= segment.length
      continue
    }
    const { from, to, length, arc } = segment
    const part = Math.min(1, rest / length)
    if (!arc) {
      const direction: Point = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
      return { at: [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part], direction }
    }
    const angle = arc.start + arc.sweep * part
    const turn = Math.sign(arc.sweep)
    return {
      at: [arc.centre[0] + arc.radius * Math.cos(angle), arc.centre[1] + arc.radius * Math.sin(angle)],
      direction: [-turn * Math.sin(angle), turn * Math.cos(angle)],
    }
  }
  return { at: path.points[0] ?? [0, 0], direction: [0, 0] }
}
