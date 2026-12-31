import { random } from '../random'

/** One value per pixel of a square that repeats without a seam, row by row. */
export type Field = Float32Array

export const field = (pixels: number): Field => new Float32Array(pixels * pixels)

/** Adds soft random patches between -amount and amount. `across` and `up` are the numbers of patches along each side. */
export function addNoise(to: Field, pixels: number, across: number, up: number, amount: number, seed: number): void {
  const [columns, rows] = [Math.min(across, pixels), Math.min(up, pixels)]
  const next = random(seed)
  const grid = new Float32Array(columns * rows)
  for (let i = 0; i < grid.length; i++) grid[i] = (next() * 2 - 1) * amount
  // Patches of different sizes start at different places, so that their edges never line up.
  const [shiftX, shiftY] = [next() * pixels, next() * pixels]
  const at = new Uint32Array(pixels)
  const share = new Float32Array(pixels)
  for (let x = 0; x < pixels; x++) {
    const place = (((x + shiftX) % pixels) * columns) / pixels
    at[x] = Math.floor(place) % columns
    share[x] = smooth(place % 1)
  }
  let [low, high] = [new Float32Array(pixels), new Float32Array(pixels)]
  let current = -1
  const fill = (line: Float32Array, row: number) => {
    const start = (row % rows) * columns
    for (let x = 0; x < pixels; x++) {
      const i = at[x]!
      const a = grid[start + i]!
      const b = grid[start + (i + 1 === columns ? 0 : i + 1)]!
      line[x] = a + (b - a) * share[x]!
    }
  }
  for (let y = 0, i = 0; y < pixels; y++) {
    const place = (((y + shiftY) % pixels) * rows) / pixels
    const row = Math.floor(place)
    if (row !== current) {
      if (row === current + 1 && current >= 0) [low, high] = [high, low]
      else fill(low, row)
      fill(high, row + 1)
      current = row
    }
    const t = smooth(place - row)
    for (let x = 0; x < pixels; x++, i++) to[i]! += low[x]! + (high[x]! - low[x]!) * t
  }
}

export const smooth = (t: number): number => t * t * (3 - 2 * t)

/** From 0 to 1 between two edges. */
export const ramp = (value: number, from: number, to: number): number => smooth(Math.min(1, Math.max(0, (value - from) / (to - from))))

/**
 * One value from -1 to 1 for each brick, board or tile. Neighbours balance each other and none stands out,
 * so that no light or dark spot shows how the square repeats on a large wall.
 */
export function balanced(rows: number, columns: number, seed: number): Float32Array {
  const next = random(seed)
  const raw = Float32Array.from({ length: rows * columns }, () => next())
  const at = (row: number, column: number) => raw[((row + rows) % rows) * columns + ((column + columns) % columns)]!
  const contrast = raw.map((value, i) => {
    const [row, column] = [Math.floor(i / columns), i % columns]
    let around = 0
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) around += at(row + dy, column + dx)
    return value - around / 9
  })
  const even = new Float32Array(raw.length)
  Array.from(contrast.keys()).sort((a, b) => contrast[a]! - contrast[b]!).forEach((i, rank) => { even[i] = (2 * rank) / (raw.length - 1) - 1 })
  return even
}
