import type { Grey } from '../sheets/raster'
import type { Box } from './types'

/** Where the sheet is drawn or written on. One byte for each pixel. */
export interface Ink {
  width: number
  height: number
  dark: Uint8Array
}

/** Between the darkest line and the paper, what counts as drawn. Thin lines are grey once a sheet is reduced. */
const DRAWN = 0.35

/** The light is already even: one limit holds for the whole sheet. */
export function inkOf({ width, height, data }: Grey): Ink {
  const counts = new Uint32Array(256)
  for (const value of data) counts[Math.max(0, Math.min(255, Math.round(value)))]!++
  const at = (share: number) => {
    let left = share * data.length
    return counts.findIndex((count) => (left -= count) <= 0)
  }
  const [darkest, paper] = [at(0.002), at(0.5)]
  const limit = paper - DRAWN * (paper - darkest)
  const dark = new Uint8Array(data.length)
  if (paper - darkest > FAINTEST) for (let i = 0; i < data.length; i++) dark[i] = data[i]! < limit ? 1 : 0
  return { width, height, dark }
}

/** Below this difference between the paper and its darkest sign, the sheet is blank. */
const FAINTEST = 24

/** Something drawn in one piece. */
export interface Blot {
  box: Box
  count: number
}

/** Everything drawn in one piece, corners touching. */
export function blots({ width, height, dark }: Ink): Blot[] {
  const parent: number[] = []
  const root = (run: number) => {
    while (parent[run] !== run) run = parent[run] = parent[parent[run]!]!
    return run
  }
  const runs: Array<readonly [from: number, to: number, row: number]> = []
  let above = 0
  let here = 0
  for (let y = 0; y < height; y++) {
    const next = runs.length
    for (let x = 0; x < width; x++) {
      if (!dark[y * width + x]) continue
      const from = x
      while (x < width && dark[y * width + x]) x++
      const run = runs.push([from, x, y]) - 1
      parent.push(run)
      while (above < here && runs[above]![1] < from) above++
      for (let other = above; other < here && runs[other]![0] <= x; other++) {
        const [a, b] = [root(run), root(other)]
        if (a !== b) parent[Math.max(a, b)] = Math.min(a, b)
      }
    }
    above = next
    here = runs.length
  }
  const found = new Map<number, { box: [number, number, number, number]; count: number }>()
  runs.forEach(([from, to, y], run) => {
    const key = root(run)
    const blot = found.get(key)
    if (!blot) return void found.set(key, { box: [from, y, to, y + 1], count: to - from })
    const { box } = blot
    box[0] = Math.min(box[0], from)
    box[2] = Math.max(box[2], to)
    box[3] = y + 1
    blot.count += to - from
  })
  return [...found.values()]
}
