import type { Size } from './types'

/** One number for each pixel, from 0 to 255, row by row. */
export interface Grey extends Size {
  data: Float32Array
}

/** From red, green, blue and opacity. */
export function greyOf(pixels: Uint8ClampedArray, { width, height }: Size): Grey {
  const data = new Float32Array(width * height)
  for (let i = 0, from = 0; i < data.length; i++, from += 4) data[i] = 0.299 * pixels[from]! + 0.587 * pixels[from + 1]! + 0.114 * pixels[from + 2]!
  return { width, height, data }
}

/** Smaller, each pixel being the mean of those it covers. */
export function reduced(grey: Grey, longest: number): Grey {
  const scale = longest / Math.max(grey.width, grey.height)
  if (scale >= 1) return grey
  const size = { width: Math.round(grey.width * scale), height: Math.round(grey.height * scale) }
  const narrow = across(grey.data, grey.width, grey.height, size.width)
  return { ...size, data: turned(across(turned(narrow, size.width, grey.height), grey.height, size.width, size.height), size.height, size.width) }
}

/** Every row with fewer pixels. */
function across(data: Float32Array, width: number, height: number, next: number): Float32Array {
  const out = new Float32Array(next * height)
  const step = width / next
  for (let x = 0; x < next; x++) {
    const [from, to] = [x * step, Math.min(width, (x + 1) * step)]
    for (let at = Math.floor(from); at < to; at++) {
      const share = (Math.min(to, at + 1) - Math.max(from, at)) / step
      for (let y = 0; y < height; y++) out[y * next + x]! += data[y * width + at]! * share
    }
  }
  return out
}

function turned(data: Float32Array, width: number, height: number): Float32Array {
  const out = new Float32Array(data.length)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out[x * height + y] = data[y * width + x]!
  return out
}

/** Without the dark lines and the dark spots that are narrower than twice `reach`. Large shapes keep their edges. */
export function withoutLines({ width, height, data }: Grey, reach: number): Grey {
  const both = (from: Float32Array, pick: (a: number, b: number) => number) =>
    turned(extremes(turned(extremes(from, width, height, reach, pick), width, height), height, width, reach, pick), height, width)
  return { width, height, data: both(both(data, Math.max), Math.min) }
}

/** The largest, or the smallest, of the pixels around each one in its row: two passes, whatever the reach. */
function extremes(data: Float32Array, width: number, height: number, reach: number, pick: (a: number, b: number) => number): Float32Array {
  const out = new Float32Array(data.length)
  const wide = 2 * reach + 1
  const [before, after] = [new Float32Array(width), new Float32Array(width)]
  for (let row = 0; row < data.length; row += width) {
    for (let x = 0; x < width; x++) before[x] = x % wide === 0 ? data[row + x]! : pick(before[x - 1]!, data[row + x]!)
    for (let x = width - 1; x >= 0; x--) after[x] = x === width - 1 || x % wide === wide - 1 ? data[row + x]! : pick(after[x + 1]!, data[row + x]!)
    for (let x = 0; x < width; x++) out[row + x] = pick(after[Math.max(0, x - reach)]!, before[Math.min(width - 1, x + reach)]!)
  }
  return out
}
