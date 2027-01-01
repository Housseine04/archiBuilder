import type { Point } from '../core/types'
import { clean } from '../core/values'

export const plus = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]]
export const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]]
export const times = (a: Point, by: number): Point => [a[0] * by, a[1] * by]
export const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1]
/** Positive when `b` is to the left of `a`. */
export const cross = (a: Point, b: Point): number => a[0] * b[1] - a[1] * b[0]
export const gap = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1])
export const middleOf = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
export const leftOf = ([x, y]: Point): Point => [-y, x]
export const cleaned = ([x, y]: Point): Point => [clean(x), clean(y)]

/** The point at a distance from another one, in a direction of length 1. */
export const from = (at: Point, direction: Point, distance: number): Point =>
  [at[0] + direction[0] * distance, at[1] + direction[1] * distance]

/** The direction from one point to another, of length 1. */
export function towards(a: Point, b: Point): Point {
  const length = gap(a, b)
  return length === 0 ? [1, 0] : [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
}

/** The nearest place on a segment. `along` is its distance from the start. */
export function nearestOn(at: Point, a: Point, b: Point): { at: Point; along: number; gap: number } {
  const length = gap(a, b)
  const direction = towards(a, b)
  const along = Math.min(length, Math.max(0, dot(minus(at, a), direction)))
  const place = from(a, direction, along)
  return { at: place, along, gap: gap(at, place) }
}

/** How far a line that leaves a point, in a direction of length 1, goes before it meets a segment. Null when it does not, and negative behind the point. */
export function alongTo(at: Point, direction: Point, a: Point, b: Point): number | null {
  const [before, after] = [cross(direction, minus(a, at)), cross(direction, minus(b, at))]
  if (before * after > 0 || before === after) return null
  return dot(minus(a, at), direction) + (dot(minus(b, a), direction) * before) / (before - after)
}

/** Where two lines meet, each given by a point and a direction of length 1. Null when they are nearly parallel. */
export function meet(p: Point, d: Point, q: Point, e: Point): Point | null {
  const turn = cross(d, e)
  if (Math.abs(turn) < 1e-3) return null
  return from(p, d, cross(minus(q, p), e) / turn)
}

export const ofAngle = (degrees: number): Point => {
  const angle = (degrees * Math.PI) / 180
  return [Math.cos(angle), Math.sin(angle)]
}

/** In degrees, from +x, anticlockwise. */
export const angleOf = ([x, y]: Point): number => (Math.atan2(y, x) * 180) / Math.PI

export function turned(at: Point, centre: Point, degrees: number): Point {
  const [cos, sin] = ofAngle(degrees)
  const [x, y] = minus(at, centre)
  return [centre[0] + x * cos - y * sin, centre[1] + x * sin + y * cos]
}

/** From 0 included to 360 excluded. */
export const wholeTurn = (degrees: number): number => clean(((degrees % 360) + 360) % 360) % 360

export const rounded = (value: number, step: number): number => clean(Math.round(value / step) * step)

/** The item with the smallest measure, no further than the limit. The first of equals. */
export function nearest<T>(items: Iterable<T>, limit: number, measure: (item: T) => number): T | undefined {
  let [best, least]: [T | undefined, number] = [undefined, limit]
  for (const item of items) {
    const value = measure(item)
    if (value > least || (best !== undefined && value === least)) continue
    best = item
    least = value
  }
  return best
}
