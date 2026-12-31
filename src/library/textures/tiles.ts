import type { Texture } from '../types'
import { addNoise, balanced, field, ramp } from './noise'
import { lightness, mix, surface, times, variation, type Rgb } from './surface'

/** Square tiles of 0.60 m, joint included, laid in line. */
const SIZE = 2.4
const TILES = 4
const JOINT = 0.004
const GROUT: Rgb = [150, 146, 138]

export function tiles(colour: Rgb, pixels: number): Texture {
  const tone = field(pixels)
  const height = field(pixels)
  const cover = field(pixels)
  const step = SIZE / pixels
  const own = variation(colour)
  const wide = SIZE / TILES
  const tones = balanced(TILES, TILES, 91)
  addNoise(tone, pixels, 17, 19, 0.012 * own, 92)
  addNoise(tone, pixels, 37, 45, 0.018 * own, 93)
  addNoise(tone, pixels, 110, 140, 0.016 * own, 94)
  addNoise(tone, pixels, 512, 512, 0.026 * own, 95)
  addNoise(height, pixels, 300, 300, 0.00006, 96)
  for (let y = 0, i = 0; y < pixels; y++) {
    const level = (y + 0.5) * step
    const row = Math.floor(level / wide)
    const bed = Math.min(level - row * wide, (row + 1) * wide - level)
    for (let x = 0; x < pixels; x++, i++) {
      const along = (x + 0.5) * step
      const column = Math.floor(along / wide)
      const edge = Math.min(bed, along - column * wide, (column + 1) * wide - along)
      const share = Math.min(1, JOINT / step) * (1 - ramp(edge, JOINT / 2 - step * 0.4, JOINT / 2 + step * 0.7))
      cover[i] = share
      tone[i] = (tone[i]! + tones[row * TILES + column]! * 0.017 * own) * (1 - share)
      height[i]! -= 0.0012 * (1 - ramp(edge, JOINT / 2 - 0.001, JOINT / 2 + 0.003))
    }
  }
  const joint = lightness(colour) > 0.35 ? mix(times(colour, 0.72), GROUT, 0.35) : mix(colour, GROUT, 0.4)
  return surface({ size: SIZE, pixels, colour, tone, joint: { cover, colour: joint }, height, roughness: 0.5 })
}
