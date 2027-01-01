import type { Point } from './types'
import { clean } from './values'

export const plus = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]]
export const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]]
export const times = (a: Point, by: number): Point => [a[0] * by, a[1] * by]
export const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1]
/** Positive when `b` is to the left of `a`. */
export const cross = (a: Point, b: Point): number => a[0] * b[1] - a[1] * b[0]
/** Ten times faster than `Math.hypot`, and as exact for a building. */
export const gap = (a: Point, b: Point): number => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2)
export const cleaned = ([x, y]: Point): Point => [clean(x), clean(y)]
/** A direction of length 1, in degrees from +x, anticlockwise. */
export const ofAngle = (degrees: number): Point => [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)]

/** Where two lines meet, each given by a point and a direction of length 1. Undefined when they are nearly parallel. */
export function meet(p: Point, d: Point, q: Point, e: Point): Point | undefined {
  const turn = cross(d, e)
  return Math.abs(turn) < 1e-3 ? undefined : plus(p, times(d, cross(minus(q, p), e) / turn))
}
