import type { Point } from '../core/types'
import type { Placed, Size, Spot } from './types'

/** How a straight picture lies in the building. Its pixels go down, the plan goes up. */

/** As a canvas takes it: x = a·px + c·py + e, y = b·px + d·py + f. */
export type Transform = readonly [a: number, b: number, c: number, d: number, e: number, f: number]

/** From the pixels of the picture to the axes of the project. */
export function transformOf({ at, rotation, metresPerPixel }: Placed, { height }: Size): Transform {
  const angle = (rotation * Math.PI) / 180
  const [along, up] = [Math.cos(angle) * metresPerPixel, Math.sin(angle) * metresPerPixel]
  return [along, up, up, -along, at[0] - up * height, at[1] + along * height]
}

/** The same on a screen, for a plan whose origin is at (x, y) and where a metre has `scale` pixels. */
export function onScreen(placed: Placed, size: Size, view: { x: number; y: number; scale: number }): Transform {
  const [a, b, c, d, e, f] = transformOf(placed, size)
  const { x, y, scale } = view
  return [a * scale, -b * scale, c * scale, -d * scale, x + e * scale, y - f * scale]
}

export function toProject(placed: Placed, size: Size, [x, y]: Spot): Point {
  const [a, b, c, d, e, f] = transformOf(placed, size)
  return [a * x + c * y + e, b * x + d * y + f]
}

export function toPicture(placed: Placed, size: Size, [x, y]: Point): Spot {
  const [a, b, c, d, e, f] = transformOf(placed, size)
  const area = a * d - b * c
  return [(d * (x - e) - c * (y - f)) / area, (a * (y - f) - b * (x - e)) / area]
}

const gap = (a: Spot, b: Spot) => Math.hypot(b[0] - a[0], b[1] - a[1])

/** The length between two places of the picture, in metres. */
export const measured = (metresPerPixel: number, [a, b]: readonly [Spot, Spot]): number => gap(a, b) * metresPerPixel

/** Puts a place of the picture on a place of the project, turned and scaled as asked. */
export function held(size: Size, spot: Spot, point: Point, rotation: number, metresPerPixel: number): Placed {
  const [x, y] = toProject({ at: [0, 0], rotation, metresPerPixel }, size, spot)
  return { at: [point[0] - x, point[1] - y], rotation, metresPerPixel }
}

/** A trusted length gives the scale. What is in the middle of it stays where it was. */
export function scaledBy(placed: Placed | undefined, size: Size, ends: readonly [Spot, Spot], length: number): Placed {
  const metresPerPixel = length / gap(...ends)
  if (!placed) return { at: [0, 0], rotation: 0, metresPerPixel }
  const middle: Spot = [(ends[0][0] + ends[1][0]) / 2, (ends[0][1] + ends[1][1]) / 2]
  return held(size, middle, toProject(placed, size, middle), placed.rotation, metresPerPixel)
}

/** The same place on the sheet and in the building. */
export interface Pair {
  spot: Spot
  point: Point
}

/**
 * Lines the sheet up with one or two places. One place moves it. Two places also turn it, and give its scale when `scale` is null.
 * With a scale that is already known, the two places may not both fit: the difference is shared between them, and given in metres.
 */
export function lined(size: Size, pairs: readonly [Pair, Pair?], rotation: number, scale: number | null): { placed: Placed; gap: number } | null {
  const [a, b] = pairs
  if (!b) return scale === null ? null : { placed: held(size, a.spot, a.point, rotation, scale), gap: 0 }
  const [onSheet, inPlan] = [gap(a.spot, b.spot), gap(a.point, b.point)]
  if (onSheet === 0 || inPlan === 0) return null
  const turned = Math.atan2(b.point[1] - a.point[1], b.point[0] - a.point[0]) - Math.atan2(a.spot[1] - b.spot[1], b.spot[0] - a.spot[0])
  const degrees = (turned * 180) / Math.PI
  const metresPerPixel = scale ?? inPlan / onSheet
  const middle = <T extends Spot | Point>(p: T, q: T) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as const
  return {
    placed: held(size, middle(a.spot, b.spot), middle(a.point, b.point), degrees - 360 * Math.round(degrees / 360), metresPerPixel),
    gap: Math.abs(onSheet * metresPerPixel - inPlan),
  }
}

/** The place of the same sheet once its picture has changed, from where some of its places went. */
export function followed(placed: Placed, before: Size, after: Size, moved: readonly (readonly [from: Spot, to: Spot])[]): Placed {
  const pairs = moved.map(([from, to]) => ({ from: [to[0], after.height - to[1]] as const, to: toProject(placed, before, from) }))
  const mean = (pick: (pair: (typeof pairs)[number]) => number) => pairs.reduce((sum, pair) => sum + pick(pair), 0) / pairs.length
  const [u, v, x, y] = [mean((p) => p.from[0]), mean((p) => p.from[1]), mean((p) => p.to[0]), mean((p) => p.to[1])]
  let [cos, sin, wide] = [0, 0, 0]
  for (const { from, to } of pairs) {
    const [du, dv, dx, dy] = [from[0] - u, from[1] - v, to[0] - x, to[1] - y]
    cos += du * dx + dv * dy
    sin += du * dy - dv * dx
    wide += du * du + dv * dv
  }
  const metresPerPixel = Math.hypot(cos, sin) / wide
  return held(after, [u, after.height - v], [x, y], (Math.atan2(sin, cos) * 180) / Math.PI, metresPerPixel)
}
