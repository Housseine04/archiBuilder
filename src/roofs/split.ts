import type { Point } from '../core/types'
import { cross, dot, minus, unit } from './net'

/** The parts of a surface around a point, anticlockwise, that are about to move. */
export interface Fan {
  /** Direction 0 is between the last part and part 0, direction 1 between part 0 and part 1, and so on. */
  rays: readonly Point[]
  /** How the point where three parts meet moves. Null when they never meet in one point. */
  meeting(i: number, j: number, k: number): Point | null
  /** Whether a part may be squeezed between two lines in one direction: the outside, at the end of an upright step. */
  isThin(i: number, ray: Point): boolean
}

/** A point where the parts between two others, and these two, meet. */
interface Way {
  at: Point
  /** Those that meet there, from the first to the last. */
  parts: readonly number[]
  /** The directions of the lines between one part and the next. */
  rays: readonly Point[]
  /** The new lines that leave from there, and those that leave from their ends. */
  lines: ReadonlyArray<readonly [number, number]>
}

/** Points that move apart by less, for each metre, stay together. */
const STILL = 1e-9
const STRAIGHT = 1e-9

/**
 * Which new lines appear when the point comes apart, as pairs of parts that touch from then on. Around each new point, the parts must
 * still follow each other in the same order. Null when there is no such way.
 */
export function split({ rays, meeting, isThin }: Fan): ReadonlyArray<readonly [number, number]> | null {
  const known = new Map<string, Way[]>()

  /** Whether the parts go once around a point, when `back` is the direction of the line between the last one and the first one. */
  const fits = ({ parts, rays: own }: Way, back: Point) => {
    const all = [back, ...own, back]
    const angles = parts.map((_, i) => turned(all[i]!, all[i + 1]!))
    return angles.every((angle, i) => angle > 0 || isThin(parts[i]!, all[i]!)) && Math.abs(angles.reduce((total, angle) => total + angle, -2 * Math.PI)) < 1e-6
  }
  /** What is beside a point, from one part to another: the points that stay there with it, or a line to the others. */
  const branches = (i: number, j: number, at: Point): Way[] => {
    if (j === i + 1) return [{ at, parts: [i, j], rays: [rays[j]!], lines: [] }]
    return waysBetween(i, j).flatMap((way): Way[] => {
      const gap = minus(way.at, at)
      if (Math.hypot(...gap) < STILL) return [way]
      const ray = unit([0, 0], gap)
      return fits(way, [-ray[0], -ray[1]]) ? [{ at, parts: [i, j], rays: [ray], lines: [[i, j], ...way.lines] }] : []
    })
  }
  const waysBetween = (i: number, j: number): Way[] => {
    const key = `${i} ${j}`
    const ready = known.get(key)
    if (ready) return ready
    const ways = new Map<string, Way>()
    for (let apex = i + 1; apex < j; apex++) {
      const at = meeting(i, apex, j)
      if (!at) continue
      const ends = branches(apex, j, at)
      for (const start of branches(i, apex, at)) {
        for (const end of ends) {
          const way = { at, parts: [...start.parts, ...end.parts.slice(1)], rays: [...start.rays, ...end.rays], lines: [...start.lines, ...end.lines] }
          ways.set(`${way.parts.join()} ${way.lines.join()}`, way)
        }
      }
    }
    known.set(key, [...ways.values()])
    return [...ways.values()]
  }

  return waysBetween(0, rays.length - 1).find((way) => fits(way, rays[0]!))?.lines ?? null
}

/** From one direction to another, anticlockwise, from 0 to a whole turn. */
export function turned(a: Point, b: Point): number {
  const angle = Math.atan2(cross(a, b), dot(a, b))
  return Math.abs(angle) < STRAIGHT ? 0 : angle < 0 ? angle + 2 * Math.PI : angle
}
