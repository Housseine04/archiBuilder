import type { Spot } from '../mesh'

export const add = (a: Spot, b: Spot, by = 1): Spot => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by]
export const less = (a: Spot, b: Spot): Spot => add(a, b, -1)
export const dot = (a: Spot, b: Spot): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Spot, b: Spot): Spot => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = (a: Spot): Spot => add([0, 0, 0], a, 1 / (Math.hypot(...a) || 1))
export const mix = (a: Spot, b: Spot, t: number): Spot => add(a, less(b, a), t)
export const gap = (a: Spot, b: Spot): number => Math.hypot(...less(a, b))

/** Degrees: leaning forward, leaning to the side of +x, and turned to the left. */
export type Turn = readonly [forward: number, side?: number, twist?: number]

/** Where a part of the body is, and how it is turned. Upright and unturned: x across, y to the back, z up. */
export interface Frame {
  at: Spot
  x: Spot
  y: Spot
  z: Spot
}

/** A person faces -y, so leaning forward brings the top towards -y. */
export function frame(at: Spot, [forward, side = 0, twist = 0]: Turn): Frame {
  const [[cf, sf], [cs, ss], [ct, st]] = [forward, side, twist].map((degrees) => {
    const angle = (degrees * Math.PI) / 180
    return [Math.cos(angle), Math.sin(angle)] as const
  }) as [Pair, Pair, Pair]
  const turn = ([x, y, z]: Spot): Spot => {
    const [a, b] = [y * cf - z * sf, y * sf + z * cf]
    const [c, d] = [x * cs + b * ss, b * cs - x * ss]
    return [c * ct - a * st, c * st + a * ct, d]
  }
  return { at, x: turn([1, 0, 0]), y: turn([0, 1, 0]), z: turn([0, 0, 1]) }
}
type Pair = readonly [number, number]

/** From the axes of a part of the body to those of the person. */
export const place = ({ at, x, y, z }: Frame, [a, b, c]: Spot): Spot => add(add(add(at, x, a), y, b), z, c)

/** The bend of an arm or a leg: two bones of known lengths from `from` to `to`, bent towards `hint`. */
export function bent(from: Spot, to: Spot, upper: number, lower: number, hint: Spot): { joint: Spot; end: Spot } {
  const along = unit(less(to, from))
  const reach = Math.min(gap(from, to), (upper + lower) * 0.998)
  const near = (upper ** 2 - lower ** 2 + reach ** 2) / (2 * reach)
  const aside = unit(add(hint, along, -dot(hint, along)))
  return { joint: add(add(from, along, near), aside, Math.sqrt(Math.max(0, upper ** 2 - near ** 2))), end: add(from, along, reach) }
}
