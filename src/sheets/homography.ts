import type { Corners, Spot } from './types'

/** A change of plane, row by row: where each place of a flat sheet is seen in a photo. */
export type Matrix = readonly [number, number, number, number, number, number, number, number, number]

export function seen([a, b, c, d, e, f, g, h, i]: Matrix, [x, y]: Spot): Spot {
  const depth = g * x + h * y + i
  return [(a * x + b * y + c) / depth, (d * x + e * y + f) / depth]
}

export function times(m: Matrix, n: Matrix): Matrix {
  const cell = (row: number, column: number) => m[row * 3]! * n[column]! + m[row * 3 + 1]! * n[column + 3]! + m[row * 3 + 2]! * n[column + 6]!
  return [cell(0, 0), cell(0, 1), cell(0, 2), cell(1, 0), cell(1, 1), cell(1, 2), cell(2, 0), cell(2, 1), cell(2, 2)]
}

export function inverse([a, b, c, d, e, f, g, h, i]: Matrix): Matrix {
  const scale = 1 / (a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g))
  return [
    (e * i - f * h) * scale, (c * h - b * i) * scale, (b * f - c * e) * scale,
    (f * g - d * i) * scale, (a * i - c * g) * scale, (c * d - a * f) * scale,
    (d * h - e * g) * scale, (b * g - a * h) * scale, (a * e - b * d) * scale,
  ]
}

/** From a square of side 1 to four corners. */
export function toCorners([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]: Corners): Matrix {
  const [dx1, dx2, dx3] = [x1 - x2, x3 - x2, x0 - x1 + x2 - x3]
  const [dy1, dy2, dy3] = [y1 - y2, y3 - y2, y0 - y1 + y2 - y3]
  const wide = dx1 * dy2 - dx2 * dy1
  const g = (dx3 * dy2 - dx2 * dy3) / wide
  const h = (dx1 * dy3 - dx3 * dy1) / wide
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1]
}

/** From the pixels of a straight picture to the original. */
export const fromStraight = (corners: Corners, width: number, height: number): Matrix =>
  times(toCorners(corners), [1 / width, 0, 0, 0, 1 / height, 0, 0, 0, 1])
