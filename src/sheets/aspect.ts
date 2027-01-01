import { toCorners } from './homography'
import type { Corners, Size, Spot } from './types'

/**
 * The true proportions of a sheet seen at an angle. The lens is hardly known, but the sides of the sheet are square to each other:
 * only some focal lengths make them so, and the likeliest one is kept.
 */

/** Lenses of telephones and tablets, as a part of the diagonal of the picture, and how far from it one may be. */
const USUAL = { lens: 0.62, spread: 0.3 }
/** The same when the camera says what its lens is. */
const KNOWN = 0.05
/** How far from a right angle the sides may look, in radians: the corners are never found exactly. */
const SQUARE = 0.006
/** ISO 216 sheets, from A0 to A4. What looks `near` one of them, with a `cost` that is hardly higher than the lowest, is one of them. */
const SERIES_A = { ratio: Math.SQRT2, near: 0.012, cost: 4 }

/** `lens`: what the camera says of it. Width over height. */
export function aspectOf(corners: Corners, picture: Size, lens: number | null = null): number {
  const middle: Spot = [picture.width / 2, picture.height / 2]
  const [a, b, , d, e, , g, h] = toCorners(corners.map(([x, y]) => [x - middle[0], y - middle[1]] as const) as unknown as Corners)
  // A scan, or a page: nothing to correct.
  if (Math.hypot(g, h, (a * b + d * e) / (a * e - b * d)) < 1e-9) return Math.hypot(a, d) / Math.hypot(b, e)
  const diagonal = Math.hypot(picture.width, picture.height)
  let best = { cost: Infinity, ratio: 1 }
  let standard = best
  for (let step = -1; step <= 1.5; step += 0.02) {
    const focal = (lens ?? USUAL.lens) * diagonal * Math.exp(step)
    const [across, down] = [Math.hypot(a / focal, d / focal, g), Math.hypot(b / focal, e / focal, h)]
    const slant = ((a * b + d * e) / focal ** 2 + g * h) / (across * down)
    const cost = (slant / SQUARE) ** 2 + (step / (lens ? KNOWN : USUAL.spread)) ** 2
    const ratio = across / down
    if (cost < best.cost) best = { cost, ratio }
    const one = ratio > 1 ? SERIES_A.ratio : 1 / SERIES_A.ratio
    if (Math.abs(ratio / one - 1) < SERIES_A.near && cost < standard.cost) standard = { cost, ratio: one }
  }
  return standard.cost < best.cost + SERIES_A.cost ? standard.ratio : best.ratio
}

const gap = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** The size of the straight picture that keeps every detail of the original, within a number of pixels. */
export function straightSize(corners: Corners, picture: Size, most: number, lens: number | null = null): Size {
  const [a, b, c, d] = corners
  const aspect = aspectOf(corners, picture, lens)
  const width = Math.max(gap(a, b), gap(d, c), Math.max(gap(a, d), gap(b, c)) * aspect)
  const scale = Math.min(1, Math.sqrt((most * aspect) / width ** 2))
  return { width: Math.max(1, Math.floor(width * scale + 1e-6)), height: Math.max(1, Math.floor((width * scale) / aspect + 1e-6)) }
}
