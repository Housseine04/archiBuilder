import type { Texture } from '../types'
import { addNoise, balanced, field, ramp } from './noise'
import { lightness, mix, surface, variation, type Rgb } from './surface'

const BRICK = { width: 0.21, height: 0.065 }
/** 9 bricks and joints of 0.22 m make 1.98 m. 26 courses of 0.0762 m make 1.98 m too, with joints of 11 mm. */
const SIZE = 1.98
const [COLUMNS, COURSES] = [9, 26]
const MORTAR: Rgb = [186, 178, 166]
/** How deep the joint lies behind the face of the bricks. */
const RECESS = 0.004

/** Bricks laid with each course shifted by half a brick. */
export function brick(colour: Rgb, pixels: number): Texture {
  const tone = field(pixels)
  const warmth = field(pixels)
  const height = field(pixels)
  const cover = field(pixels)
  const rough = field(pixels)
  const step = SIZE / pixels
  const own = variation(colour)
  const tones = balanced(COURSES, COLUMNS, 11)
  const hues = balanced(COURSES, COLUMNS, 12)
  const [wide, tall] = [SIZE / COLUMNS, SIZE / COURSES]

  addNoise(rough, pixels, 180, 180, 0.0011, 13)
  addNoise(rough, pixels, 60, 90, 0.0009, 14)
  addNoise(tone, pixels, 512, 512, 0.06 * own, 15)
  addNoise(tone, pixels, 130, 230, 0.05 * own, 16)
  addNoise(tone, pixels, 40, 110, 0.035 * own, 17)
  addNoise(height, pixels, 380, 380, 0.00045, 18)
  addNoise(height, pixels, 90, 150, 0.0007, 19)

  for (let y = 0, i = 0; y < pixels; y++) {
    const level = (y + 0.5) * step
    const course = Math.floor(level / tall)
    const fromBed = Math.min(level - course * tall, (course + 1) * tall - level) - (tall - BRICK.height) / 2
    const shift = course % 2 ? wide / 2 : 0
    for (let x = 0; x < pixels; x++, i++) {
      const along = ((x + 0.5) * step + shift) % SIZE
      const column = Math.floor(along / wide)
      const fromEnd = Math.min(along - column * wide, (column + 1) * wide - along) - (wide - BRICK.width) / 2
      const inside = Math.min(fromBed, fromEnd) + rough[i]!
      const brick = course * COLUMNS + column
      const share = 1 - ramp(inside, -step * 0.6, step * 0.6)
      cover[i] = share
      tone[i]! += tones[brick]! * 0.075 * own * (1 - share) - share * 0.02
      warmth[i] = hues[brick]! * 0.016 * own
      height[i]! -= RECESS * (1 - ramp(inside, -0.002, 0.0035))
    }
  }
  const joint = mix(colour, MORTAR, 0.2 + 0.55 * Math.min(1, lightness(colour) * 1.6))
  return surface({ size: SIZE, pixels, colour, tone, warmth, joint: { cover, colour: joint }, height, roughness: 0.92 })
}
