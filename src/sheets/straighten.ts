import { fromStraight, seen } from './homography'
import type { Corners, Part, Size } from './types'

/** An original that is read in pieces, so that it is never whole in memory twice. */
export interface Original {
  size: Size
  /** The largest `scale` that shows more: 1 for a photo. */
  finest: number
  /** A part of it, that many times larger or smaller: red, green, blue and opacity. */
  read(part: Part, scale: number): Promise<Size & { pixels: Uint8ClampedArray }>
}

/** Sides of the pieces, in pixels of the straight picture. */
const PIECE = 1024

export function piecesOf({ width, height }: Size): Part[] {
  const pieces: Part[] = []
  for (let top = 0; top < height; top += PIECE) {
    for (let left = 0; left < width; left += PIECE) pieces.push({ left, top, width: Math.min(PIECE, width - left), height: Math.min(PIECE, height - top) })
  }
  return pieces
}

/** One piece of the straight picture. What is outside of the original is white. */
export async function straightPiece(original: Original, corners: Corners, whole: Size, part: Part): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const out = new Uint8ClampedArray(part.width * part.height * 4).fill(255)
  const map = fromStraight(corners, whole.width, whole.height)
  const ends = [[0, 0], [part.width, 0], [part.width, part.height], [0, part.height]].map(([x, y]) => seen(map, [part.left + x!, part.top + y!]))
  const [xs, ys] = [ends.map(([x]) => x), ends.map(([, y]) => y)]
  const long = Math.max(...ends.map(([x, y], i) => Math.hypot(ends[(i + 1) % 4]![0] - x, ends[(i + 1) % 4]![1] - y) / (i % 2 ? part.height : part.width)))
  // As it is, whenever possible: nothing is then lost.
  const scale = Math.abs(long - 1) < 0.01 ? 1 : Math.min(original.finest, 1 / long)
  const edge = Math.ceil(2 / Math.min(1, scale))
  const left = Math.max(0, Math.floor(Math.min(...xs)) - edge)
  const top = Math.max(0, Math.floor(Math.min(...ys)) - edge)
  const wide = Math.min(original.size.width, Math.ceil(Math.max(...xs)) + edge) - left
  const high = Math.min(original.size.height, Math.ceil(Math.max(...ys)) + edge) - top
  if (wide < 1 || high < 1) return out

  const { width, height, pixels } = await original.read({ left, top, width: wide, height: high }, scale)
  const [sx, sy] = [width / wide, height / high]
  const [a, b, c, d, e, f, g, h, i] = map
  for (let row = 0; row < part.height; row++) {
    const y = part.top + row + 0.5
    for (let column = 0; column < part.width; column++) {
      const x = part.left + column + 0.5
      const depth = g * x + h * y + i
      // Between the middles of four pixels.
      const u = ((a * x + b * y + c) / depth - left) * sx - 0.5
      const v = ((d * x + e * y + f) / depth - top) * sy - 0.5
      if (u < -0.5 || v < -0.5 || u > width - 0.5 || v > height - 0.5) continue
      const [x0, y0] = [Math.max(0, Math.floor(u)), Math.max(0, Math.floor(v))]
      const [right, below] = [x0 + 1 < width ? 4 : 0, y0 + 1 < height ? width * 4 : 0]
      const [p, q] = [Math.max(0, u - x0), Math.max(0, v - y0)]
      const from = (y0 * width + x0) * 4
      const to = (row * part.width + column) * 4
      const [w0, w1, w2, w3] = [(1 - p) * (1 - q), p * (1 - q), (1 - p) * q, p * q]
      for (let colour = 0; colour < 3; colour++) {
        const at = from + colour
        out[to + colour] = pixels[at]! * w0 + pixels[at + right]! * w1 + pixels[at + below]! * w2 + pixels[at + right + below]! * w3
      }
    }
  }
  return out
}
