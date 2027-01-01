import type { Grey } from './raster'
import type { Spot } from './types'

/** The places where x·X + y·Y = at, with (x, y) of length 1. */
export interface Line {
  x: number
  y: number
  at: number
}

/** How far from its first place a side is searched, as a part of the picture, and how many times it is looked at along its length. */
const REACH = 0.012
const LOOKS = 120
/** The ends of a side are left out: corners are often bent. */
const ENDS = 0.04

export function cornerOf(a: Line, b: Line): Spot | null {
  const cross = a.x * b.y - a.y * b.x
  return Math.abs(cross) < 1e-3 ? null : [(a.at * b.y - b.at * a.y) / cross, (a.x * b.at - b.x * a.at) / cross]
}

/** The side of a sheet that goes near two places, where the tone changes the most, with the sheet on its right. */
export function lineThrough(grey: Grey, from: Spot, to: Spot): Line {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1])
  const [dx, dy] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long]
  const reach = Math.ceil(REACH * Math.max(grey.width, grey.height))
  const found: Spot[] = []
  for (let look = 0; look < LOOKS; look++) {
    const along = (ENDS + (1 - 2 * ENDS) * (look / (LOOKS - 1))) * long
    const tones: number[] = []
    for (let off = -reach - 2; off <= reach + 2; off++) tones.push(toneAt(grey, from[0] + dx * along - dy * off, from[1] + dy * along + dx * off))
    if (tones.some(Number.isNaN)) continue
    const steps = tones.slice(4).map((_, i) => Math.abs(tones[i + 4]! + tones[i + 3]! - tones[i + 1]! - tones[i]!))
    const best = steps.indexOf(Math.max(...steps))
    const [before, top, after] = [steps[best - 1] ?? 0, steps[best]!, steps[best + 1] ?? 0]
    if (top < 8) continue
    const off = best - reach + (after - before) / (2 * (2 * top - before - after) || 1)
    found.push([along, off])
  }
  const [slope, start] = straightest(found)
  // Back from « along the side, away from it » to the picture.
  const angle = Math.atan(slope)
  const [nx, ny] = [-dy * Math.cos(angle) - dx * Math.sin(angle), dx * Math.cos(angle) - dy * Math.sin(angle)]
  return { x: nx, y: ny, at: nx * (from[0] - dy * start) + ny * (from[1] + dx * start) }
}

/** Between four pixels. */
function toneAt({ width, height, data }: Grey, x: number, y: number): number {
  const [left, top] = [Math.floor(x), Math.floor(y)]
  if (left < 0 || top < 0 || left + 1 >= width || top + 1 >= height) return Number.NaN
  const [u, v, at] = [x - left, y - top, top * width + left]
  return (data[at]! * (1 - u) + data[at + 1]! * u) * (1 - v) + (data[at + width]! * (1 - u) + data[at + width + 1]! * u) * v
}

/** The line that most places agree with: those that are far from it weigh less at each turn. */
function straightest(places: readonly Spot[]): [slope: number, start: number] {
  const offs = places.map(([, off]) => off).sort((a, b) => a - b)
  let [slope, start] = [0, offs[offs.length >> 1] ?? 0]
  for (let turn = 0; turn < 12; turn++) {
    const near = Math.max(1, 6 / (turn + 1))
    let [n, sx, sy, sxx, sxy] = [0, 0, 0, 0, 0]
    for (const [x, y] of places) {
      const weight = 1 / (1 + ((y - start - slope * x) / near) ** 2) ** 2
      n += weight
      sx += weight * x
      sy += weight * y
      sxx += weight * x * x
      sxy += weight * x * y
    }
    const wide = n * sxx - sx * sx
    if (wide < 1e-6) break
    slope = (n * sxy - sx * sy) / wide
    start = (sy - slope * sx) / n
  }
  return [slope, start]
}
