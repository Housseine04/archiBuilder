import { toCorners } from './homography'
import type { Corners, Size, Spot } from './types'

/**
 * The true proportions of a sheet seen at an angle. The lens is not known, but the sides of the sheet are square to each other:
 * only some focal lengths make them so, and the likeliest one is kept.
 */

/** Usual lenses of telephones and tablets, as a part of the diagonal of the picture, and how far from it one may be. */
const LENS = { usual: 0.62, spread: 0.3 }
/** How far from a right angle the sides may look, in radians: the corners are never found exactly. */
const SQUARE = 0.006
/** ISO 216 sheets, from A0 to A4. One that is this near is one of them. */
const SERIES_A = { ratio: Math.SQRT2, near: 0.012 }

export function aspectOf(corners: Corners, picture: Size): number {
  const middle: Spot = [picture.width / 2, picture.height / 2]
  const [a, b, , d, e, , g, h] = toCorners(corners.map(([x, y]) => [x - middle[0], y - middle[1]] as const) as unknown as Corners)
  // A scan, or a page: nothing to correct.
  if (Math.hypot(g, h, (a * b + d * e) / (a * e - b * d)) < 1e-9) return Math.hypot(a, d) / Math.hypot(b, e)
  const diagonal = Math.hypot(picture.width, picture.height)
  let best = { cost: Infinity, ratio: 1 }
  for (let step = -1; step <= 1.5; step += 0.02) {
    const focal = LENS.usual * diagonal * Math.exp(step)
    const [across, down] = [Math.hypot(a / focal, d / focal, g), Math.hypot(b / focal, e / focal, h)]
    const slant = ((a * b + d * e) / focal ** 2 + g * h) / (across * down)
    const cost = (slant / SQUARE) ** 2 + (step / LENS.spread) ** 2
    if (cost < best.cost) best = { cost, ratio: across / down }
  }
  const { ratio } = best
  const standard = ratio > 1 ? SERIES_A.ratio : 1 / SERIES_A.ratio
  return Math.abs(ratio / standard - 1) < SERIES_A.near ? standard : ratio
}

const gap = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** The size of the straight picture that keeps every detail of the original, or more when `finest` says that it has more, within a number of pixels. */
export function straightSize(corners: Corners, picture: Size, most: number, finest = 1): Size {
  const [a, b, c, d] = corners
  const aspect = aspectOf(corners, picture)
  const width = Math.max(gap(a, b), gap(d, c), Math.max(gap(a, d), gap(b, c)) * aspect)
  const scale = Math.min(finest, Math.sqrt((most * aspect) / width ** 2))
  return { width: Math.max(1, Math.floor(width * scale + 1e-6)), height: Math.max(1, Math.floor((width * scale) / aspect + 1e-6)) }
}
