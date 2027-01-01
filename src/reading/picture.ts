import type { Grey } from '../sheets/raster'
import { chunk } from '../view/png'
import { CODE_WIDTH, writeCode } from './codes'
import { BLOCK, blocksOf } from './tokens'
import type { Part } from './types'

/** Claude limits one answer of a connector to about 150,000 signs, and a picture is written with four signs for three bytes. */
export const MOST_BYTES = 100_000

/** How much of a thin dark line stays when a sheet is reduced, between its mean with the paper and the line itself. */
const KEPT = 0.5
/**
 * From the best picture to the smallest file: how many bits a pixel takes, and from which share of the light of the paper on all is white.
 * The grain of a scan takes most of a file.
 */
const QUALITIES = [[4, 0.97], [4, 0.88], [2, 0.88], [1, 0.8]] as const

/** The size of the picture with the strip of its code. */
export const sizeOf = ({ width, height }: Part) => ({ width: Math.max(width, CODE_WIDTH), height: height + BLOCK })

/** What Claude counts for a picture. */
export const tokensOf = (part: Part): number => {
  const { width, height } = sizeOf(part)
  return blocksOf(width, height)
}

/** A part of a sheet at the size of its picture. */
export function partOf({ width: whole, height: last, data }: Grey, { box: [left, top, right, bottom], width, height }: Part): Grey {
  const out = new Float32Array(width * height)
  const [stepX, stepY] = [(right - left) / width, (bottom - top) / height]
  const pixel = (x: number, y: number) => data[Math.max(0, Math.min(last - 1, y)) * whole + Math.max(0, Math.min(whole - 1, x))]!
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [fromX, fromY] = [left + x * stepX, top + y * stepY]
      out[y * width + x] = stepX > 1 ? covered(pixel, fromX, fromY, stepX, stepY) : between(pixel, fromX + stepX / 2 - 0.5, fromY + stepY / 2 - 0.5)
    }
  }
  return { width, height, data: out }
}

type Pixels = (x: number, y: number) => number

function covered(pixel: Pixels, left: number, top: number, wide: number, high: number): number {
  let [sum, count, darkest] = [0, 0, 255]
  for (let y = Math.floor(top); y < top + high; y++) for (let x = Math.floor(left); x < left + wide; x++) {
    const value = pixel(x, y)
    sum += value
    count++
    if (value < darkest) darkest = value
  }
  return (1 - KEPT) * (sum / count) + KEPT * darkest
}

function between(pixel: Pixels, x: number, y: number): number {
  const [left, top] = [Math.floor(x), Math.floor(y)]
  const [a, b] = [x - left, y - top]
  return (pixel(left, top) * (1 - a) + pixel(left + 1, top) * a) * (1 - b) + (pixel(left, top + 1) * (1 - a) + pixel(left + 1, top + 1) * a) * b
}

/** The picture that Claude looks at: the part, and its code below. */
export async function pictureOf(content: Grey, part: Part): Promise<Uint8Array<ArrayBuffer>> {
  const { width, height } = sizeOf(part)
  const paper = brightest(content)
  let png = new Uint8Array(0)
  for (const [bits, white] of QUALITIES) {
    const pixels = new Uint8Array(width * height).fill(255)
    for (let y = 0; y < content.height; y++) for (let x = 0; x < content.width; x++) {
      pixels[y * width + x] = Math.max(0, Math.min(255, Math.round((content.data[y * content.width + x]! / (paper * white)) * 255)))
    }
    pixels.fill(0, part.height * width, (part.height + 1) * width)
    writeCode(pixels, width, part.height + 4, part.code)
    png = await greyPng(pixels, width, height, bits)
    if (png.length <= MOST_BYTES) break
  }
  return png
}

const brightest = ({ data }: Grey): number => {
  const counts = new Uint32Array(256)
  for (const value of data) counts[Math.max(0, Math.min(255, Math.round(value)))]!++
  let left = data.length / 2
  return Math.max(1, counts.findIndex((count) => (left -= count) <= 0))
}

async function greyPng(pixels: Uint8Array, width: number, height: number, bits: 4 | 2 | 1): Promise<Uint8Array<ArrayBuffer>> {
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header.set([bits, 0, 0, 0, 0], 8)
  const [each, most, line] = [8 / bits, (1 << bits) - 1, Math.ceil((width * bits) / 8)]
  const rows = new Uint8Array((line + 1) * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const shade = Math.round((pixels[y * width + x]! / 255) * most)
    const at = y * (line + 1) + 1 + Math.floor(x / each)
    rows[at] = rows[at]! | (shade << (8 - bits * ((x % each) + 1)))
  }
  const packed = new Uint8Array(await new Response(new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
  const all = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', header), chunk('IDAT', packed), chunk('IEND', new Uint8Array(0))]
  const png = new Uint8Array(all.reduce((length, { length: more }) => length + more, 0))
  let at = 0
  for (const bytes of all) {
    png.set(bytes, at)
    at += bytes.length
  }
  return png
}
