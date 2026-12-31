import type { Texture } from '../types'
import { addNoise, field } from './noise'
import { surface, variation, type Rgb } from './surface'

const SIZE = 1.2

/** A floated render with a fine grain. Nothing larger than a hand, so that it never shows how it repeats. */
export function render(colour: Rgb, pixels: number): Texture {
  const tone = field(pixels)
  const height = field(pixels)
  const own = variation(colour)
  addNoise(tone, pixels, 13, 11, 0.008 * own, 51)
  addNoise(tone, pixels, 47, 41, 0.012 * own, 52)
  addNoise(tone, pixels, 160, 150, 0.014 * own, 53)
  addNoise(tone, pixels, 512, 512, 0.03 * own, 54)
  addNoise(height, pixels, 37, 43, 0.0009, 55)
  addNoise(height, pixels, 210, 190, 0.00045, 56)
  addNoise(height, pixels, 460, 460, 0.00042, 57)
  return surface({ size: SIZE, pixels, colour, tone, height, roughness: 0.95 })
}
