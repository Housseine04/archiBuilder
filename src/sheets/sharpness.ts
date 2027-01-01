import type { Grey } from './raster'

/** A change of tone smaller than this, out of 255, may only be grain. */
const LEAST = 22
/** Nor one that is smaller than this many times the grain. */
const GRAIN = 8
/** Fewer changes of tone than this say nothing about a picture. */
const ENOUGH = 60
/** The sharpest changes tell how the lens saw: others may be soft shadows. */
const SHARPEST = 0.3

/**
 * How many pixels the edge of a line spreads over: about 2 in a sharp photo. A hand that moved blurs in one direction only, so the worse one counts.
 * Null when there is nothing to look at.
 */
export function spreadOf(pictures: readonly Grey[]): number | null {
  const spreads = [true, false].flatMap((isAcross) => {
    const widths = pictures.flatMap((picture) => widthsOf(picture, isAcross)).sort((a, b) => a - b)
    return widths.length < ENOUGH ? [] : [widths[Math.floor(widths.length * SHARPEST)]!]
  })
  return spreads.length > 0 ? Math.max(...spreads) : null
}

/** For each change from one tone to another along the rows, or along the columns: twice the way from its first to its last quarter. */
function widthsOf({ width, height, data }: Grey, isAcross: boolean): number[] {
  const [lines, long, next, line] = isAcross ? [height, width, 1, width] : [width, height, width, 1]
  const least = Math.max(LEAST, GRAIN * grainOf(data))
  const widths: number[] = []
  for (let i = 0; i < lines; i += 2) {
    const tone = (j: number) => data[i * line + j * next]!
    /** Where the tone last turned, and the furthest place since. */
    let [turned, far, sign] = [0, 0, 0]
    for (let j = 1; j < long; j++) {
      if (sign === 0) {
        if (Math.abs(tone(j) - tone(turned)) > least) [sign, far] = [Math.sign(tone(j) - tone(turned)), j]
      } else if ((tone(j) - tone(far)) * sign > 0) far = j
      else if ((tone(far) - tone(j)) * sign > least) {
        widths.push(2 * quarters(tone, turned, far))
        ;[turned, far, sign] = [far, j, -sign]
      }
    }
  }
  return widths
}

/** From the first to the last quarter of a change of tone, around its middle. */
function quarters(tone: (j: number) => number, from: number, to: number): number {
  const share = (j: number) => (tone(j) - tone(from)) / (tone(to) - tone(from))
  let middle = from
  while (share(middle) < 0.5) middle++
  let [low, high] = [middle - 1, middle]
  while (low > from && share(low) > 0.25) low--
  while (high < to && share(high) < 0.75) high++
  const at = (j: number, part: number) => j + (part - share(j)) / (share(j + 1) - share(j) || 1)
  return at(high - 1, 0.75) - at(low, 0.25)
}

/** How much the tones of a flat place move, from the small differences that are everywhere. */
function grainOf(data: Float32Array): number {
  const steps: number[] = []
  for (let i = 1; i + 1 < data.length; i += 37) steps.push(Math.abs(data[i - 1]! - 2 * data[i]! + data[i + 1]!))
  steps.sort((a, b) => a - b)
  return ((steps[steps.length >> 1] ?? 0) * 1.48) / Math.sqrt(6)
}
