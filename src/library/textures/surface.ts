import type { Texture } from '../types'
import type { Field } from './noise'

export type Rgb = readonly [red: number, green: number, blue: number]

export const rgb = (colour: string): Rgb => {
  const value = parseInt(colour.slice(1), 16)
  return [value >> 16, (value >> 8) & 255, value & 255]
}

export const mix = (a: Rgb, b: Rgb, share: number): Rgb => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share]

export const times = (a: Rgb, factor: number): Rgb => [a[0] * factor, a[1] * factor, a[2] * factor]

/** How light a colour looks, from 0 to 1. */
export const lightness = ([r, g, b]: Rgb): number => (0.3 * r + 0.59 * g + 0.11 * b) / 255

/** Natural variation would look like dirt on a white surface, and would vanish on a dark one. */
export const variation = (colour: Rgb): number => 1.35 - 0.95 * lightness(colour) ** 2

interface Surface {
  size: number
  pixels: number
  colour: Rgb
  /** Lighter or darker than the chosen colour, as a share of it. */
  tone: Field
  /** Warmer or cooler, as a share. */
  warmth?: Field
  /** Where the joint shows, from 0 to 1, and its colour. */
  joint?: { cover: Field; colour: Rgb }
  /** Relief in metres. */
  height: Field
  roughness: number
  metalness?: number
}

export function surface({ size, pixels, colour, tone, warmth, joint, height, roughness, metalness = 0 }: Surface): Texture {
  const data = new Uint8ClampedArray(pixels * pixels * 4)
  // The average stays the colour chosen by the architect.
  let average = 0
  for (let i = 0; i < tone.length; i++) average += tone[i]!
  average /= tone.length
  const [r, g, b] = colour
  const [jr, jg, jb] = joint?.colour ?? colour
  for (let i = 0, to = 0; i < tone.length; i++, to += 4) {
    const light = 1 + tone[i]! - average
    const warm = warmth ? warmth[i]! : 0
    const cover = joint ? joint.cover[i]! : 0
    const own = 1 - cover
    data[to] = r * (light + warm) * own + jr * light * cover
    data[to + 1] = g * light * own + jg * light * cover
    data[to + 2] = b * (light - warm) * own + jb * light * cover
    data[to + 3] = 255
  }
  return { size, pixels, colour: data, normal: normals(height, pixels, size / pixels), roughness, metalness }
}

function normals(height: Field, pixels: number, step: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(pixels * pixels * 4)
  const scale = 1 / (2 * step)
  for (let y = 0, to = 0; y < pixels; y++) {
    const row = y * pixels
    const above = ((y + 1) % pixels) * pixels
    const below = ((y + pixels - 1) % pixels) * pixels
    for (let x = 0; x < pixels; x++, to += 4) {
      const right = x + 1 === pixels ? 0 : x + 1
      const left = x === 0 ? pixels - 1 : x - 1
      const dx = (height[row + left]! - height[row + right]!) * scale
      const dy = (height[below + x]! - height[above + x]!) * scale
      const length = 127.5 / Math.sqrt(dx * dx + dy * dy + 1)
      data[to] = 127.5 + dx * length
      data[to + 1] = 127.5 + dy * length
      data[to + 2] = 127.5 + length
      data[to + 3] = 255
    }
  }
  return data
}

/** Pixels on a side for a surface that is the same everywhere: more would only use memory. */
const FLAT = 4

export function flat(colour: Rgb, roughness: number, opacity = 1): Texture {
  const data = new Uint8ClampedArray(FLAT * FLAT * 4)
  for (let i = 0; i < data.length; i += 4) data.set([...colour, 255 * opacity], i)
  return { size: 1, pixels: FLAT, colour: data, normal: null, roughness, metalness: 0 }
}
