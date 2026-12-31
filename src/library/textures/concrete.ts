import type { Texture } from '../types'
import { random } from '../random'
import { addNoise, field, ramp } from './noise'
import { surface, variation, type Rgb } from './surface'

/** Formwork panels of 2.40 x 1.20 m, held by ties every 0.60 m. */
const SIZE = 2.4
const PANEL = 1.2
const TIE = { every: 0.6, radius: 0.013, depth: 0.006 }
const GROOVE = { width: 0.005, depth: 0.0015 }
const BUBBLES = 260

export function concrete(colour: Rgb, pixels: number): Texture {
  const tone = field(pixels)
  const height = field(pixels)
  const step = SIZE / pixels
  const own = variation(colour)

  addNoise(tone, pixels, 7, 5, 0.005 * own, 31)
  addNoise(tone, pixels, 13, 11, 0.01 * own, 32)
  addNoise(tone, pixels, 27, 23, 0.016 * own, 33)
  addNoise(tone, pixels, 61, 53, 0.018 * own, 34)
  addNoise(tone, pixels, 150, 130, 0.014 * own, 35)
  addNoise(tone, pixels, 512, 512, 0.022 * own, 36)
  // Faint vertical traces left by the water.
  addNoise(tone, pixels, 170, 7, 0.01 * own, 37)
  addNoise(height, pixels, 400, 400, 0.00012, 38)
  addNoise(height, pixels, 40, 40, 0.0004, 39)

  const next = random(41)
  const stamp = (cx: number, cy: number, radius: number, dark: number, deep: number) => {
    const reach = Math.ceil(radius / step) + 1
    const [px, py] = [Math.floor(cx / step), Math.floor(cy / step)]
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const away = Math.hypot((px + dx + 0.5) * step - cx, (py + dy + 0.5) * step - cy)
      const share = Math.min(1, (radius / step) * 1.4) * (1 - ramp(away, radius - step * 0.6, radius + step * 0.6))
      const i = ((py + dy + pixels) % pixels) * pixels + ((px + dx + pixels) % pixels)
      tone[i]! -= dark * share
      height[i]! -= deep * share
    }
  }
  for (let i = 0; i < BUBBLES; i++) stamp(next() * SIZE, next() * SIZE, 0.0012 + 0.0022 * next() ** 3, 0.1 * own + 0.06, 0.001)
  for (let y = TIE.every / 2; y < SIZE; y += TIE.every) for (let x = TIE.every / 2; x < SIZE; x += TIE.every) stamp(x, y, TIE.radius, 0.3, TIE.depth)

  const groove = (distance: number) => Math.min(1, GROOVE.width / step) * (1 - ramp(distance, GROOVE.width / 2 - step * 0.5, GROOVE.width / 2 + step * 0.8))
  for (let y = 0, i = 0; y < pixels; y++) {
    const level = (y + 0.5) * step
    const bed = groove(Math.min(level % PANEL, PANEL - (level % PANEL)))
    for (let x = 0; x < pixels; x++, i++) {
      const along = (x + 0.5) * step
      const line = Math.max(bed, groove(Math.min(along, SIZE - along)))
      tone[i]! -= 0.13 * line
      height[i]! -= GROOVE.depth * line
    }
  }
  return surface({ size: SIZE, pixels, colour, tone, height, roughness: 0.85 })
}
