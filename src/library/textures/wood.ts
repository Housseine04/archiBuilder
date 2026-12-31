import type { Texture } from '../types'
import { random } from '../random'
import { addNoise, balanced, field, ramp } from './noise'
import { surface, times, variation, type Rgb } from './surface'

/** 18 rows of 0.14 m make 2.52 m. Two boards of different lengths, 2.52 m together, fill each row. */
const SIZE = 2.52
const ROWS = 18
const GAP = 0.0022

export function wood(colour: Rgb, pixels: number): Texture {
  const tone = field(pixels)
  const warmth = field(pixels)
  const height = field(pixels)
  const cover = field(pixels)
  const grain = field(pixels)
  const wave = field(pixels)
  const step = SIZE / pixels
  const own = variation(colour)
  const wide = SIZE / ROWS

  addNoise(grain, pixels, 5, 250, 0.5, 71)
  addNoise(grain, pixels, 11, 540, 0.5, 72)
  addNoise(grain, pixels, 75, 720, 0.45, 73)
  addNoise(wave, pixels, 8, 52, 0.5, 74)
  addNoise(wave, pixels, 22, 116, 0.14, 75)

  const next = random(76)
  const tones = balanced(ROWS, 2, 77)
  const board = (i: number) => ({
    tone: tones[i]! * 0.045 * own,
    warm: (next() * 2 - 1) * 0.007 * own,
    heart: (next() - 0.5) * wide * 1.1,
    // Flat boards show arches, the others straight lines.
    arch: (next() < 0.6 ? 700 + 500 * next() : 90) * (next() < 0.5 ? -1 : 1),
    rings: 3.5 + 3 * next(),
  })
  const rows = Array.from({ length: ROWS }, (_, i) => ({
    // Ends far from those of the row below, never aligned.
    start: ((i * 0.382 + 0.08 * next()) % 1) * SIZE,
    first: 1 + 0.5 * next(),
    boards: [board(2 * i), board(2 * i + 1)] as const,
  }))

  for (let y = 0, i = 0; y < pixels; y++) {
    const level = (y + 0.5) * step
    const index = Math.floor(level / wide)
    const row = rows[index]!
    const across = level - (index + 0.5) * wide
    const side = wide / 2 - Math.abs(across)
    const line = y * pixels
    for (let x = 0; x < pixels; x++, i++) {
      const place = ((x + 0.5) * step - row.start + SIZE) % SIZE
      const second = place > row.first
      const board = row.boards[second ? 1 : 0]
      const along = second ? place - row.first : place
      const length = second ? SIZE - row.first : row.first
      // Each board reads its own part of the grain, so that the grain breaks at its end.
      const from = line + Math.floor((((second ? 0.47 : 0) + (0.94 * along) / SIZE) % 1) * pixels)
      const off = across - board.heart
      const ring = Math.sin(2 * Math.PI * (along * board.rings * 0.5 + off * off * board.arch + Math.abs(off) * 12 + wave[from]! * 1.5))
      const dark = ring > 0 ? ring * ring : 0
      const fibre = grain[from]!
      const edge = Math.min(side, along, length - along)
      const gap = Math.min(1, GAP / step) * (1 - ramp(edge, GAP / 2 - step * 0.4, GAP / 2 + step * 0.7))
      cover[i] = gap
      tone[i] = (board.tone + (0.07 * fibre - 0.06 * dark) * own) * (1 - gap)
      warmth[i] = board.warm + 0.012 * dark
      height[i] = 0.00011 * fibre - 0.00008 * dark - 0.0011 * (1 - ramp(edge, 0, 0.004))
    }
  }
  return surface({ size: SIZE, pixels, colour, tone, warmth, joint: { cover, colour: times(colour, 0.34) }, height, roughness: 0.62 })
}
