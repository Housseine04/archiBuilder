import type { Texture } from '../types'
import { addNoise, field } from './noise'
import { flat, lightness, surface, type Rgb } from './surface'

const SIZE = 1.2

/** Zinc, steel and aluminium are middle greys. Any other colour, black and white included, is paint on metal. */
function bare(colour: Rgb): boolean {
  const light = lightness(colour)
  return light > 0.4 && light < 0.85 && Math.max(...colour) - Math.min(...colour) < 24
}

export function metal(colour: Rgb, pixels: number): Texture {
  if (!bare(colour)) return flat(colour, 0.45)
  const tone = field(pixels)
  const height = field(pixels)
  addNoise(tone, pixels, 41, 60, 0.008, 111)
  addNoise(tone, pixels, 110, 150, 0.01, 112)
  addNoise(tone, pixels, 5, 420, 0.018, 113)
  addNoise(tone, pixels, 40, 512, 0.014, 114)
  addNoise(height, pixels, 5, 420, 0.00003, 115)
  return surface({ size: SIZE, pixels, colour, tone, height, roughness: 0.42, metalness: 0.7 })
}
