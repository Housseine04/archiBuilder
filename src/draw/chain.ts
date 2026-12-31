import { decimal } from '../core/french'
import { TEXT } from './pens'
import { line, words } from './paper'
import { textWidth } from './text'
import type { Mark, Spot } from './types'

/** Sizes on paper, in millimetres. */
const TICK = 1.1
const PAST = 1
const GAP = 0.7
/** Height of a figure, as a part of its size. */
const FIGURE = 0.72
/** Between two figures, and between a figure and the strokes on both sides of it. */
const AIR = 0.8
/** A figure moved further than this along its chain is led back to what it measures. */
const FAR = 1.5
/** Lengths under this are not dimensioned: they come from rounding. In metres. */
const SMALLEST = 0.002
/** Between two chains, one outside the other. */
export const ROW = 8

export interface ChainPlace {
  /** On paper, where the distance 0 of the chain is. */
  at: Spot
  /** Length 1, along the chain. */
  direction: Spot
  /** Length of the thin lines that point towards what is measured, on the left of the direction. Negative: on the right. */
  reach: number
}

/** A line of dimensions between stops given in metres. Figures that would touch its strokes are moved beside it. */
export function chain(stops: readonly number[], mm: number, { at: [x, y], direction: [dx, dy], reach }: ChainPlace): Mark[] {
  const places = stopsOf(stops)
  if (places.length < 2) return []
  const size = TEXT.dimension
  // Figures are read from the bottom or from the right of the sheet.
  const flips = dx < -1e-6 || (Math.abs(dx) <= 1e-6 && dy < 0)
  const up = flips ? -1 : 1
  const turned = (Math.atan2(dy * up, dx * up) * 180) / Math.PI
  const spot = (along: number, aside: number): Spot => [x + dx * along - dy * aside, y + dy * along + dx * aside]

  const marks: Mark[] = [line('dimension', [spot(places[0]! * mm - PAST, 0), spot(places.at(-1)! * mm + PAST, 0)])]
  for (const place of places) {
    const along = place * mm
    marks.push(
      line('dimension', [spot(along, -Math.sign(reach || 1) * PAST), spot(along, reach)]),
      line('edge', [spot(along - TICK / 1.5, -TICK / 1.5), spot(along + TICK / 1.5, TICK / 1.5)]),
    )
  }
  // A figure without room between its two strokes stands beside the chain, on the side away from what is measured:
  // past the ends of the strokes, and past the other figures when they are on that side.
  const side = -Math.sign(reach || 1)
  const beside = side === up ? GAP + FIGURE * size + PAST / 2 : PAST + PAST / 2
  let last = -Infinity
  places.slice(1).forEach((end, i) => {
    const [from, text] = [places[i]!, decimal(end - places[i]!)]
    const width = textWidth(text, size)
    const middle = ((from + end) / 2) * mm
    if (hasRoom(end - from, mm)) {
      marks.push(words('dimension', spot(middle, GAP * up), text, size, { turned }))
      return
    }
    const along = Math.max(middle, last + AIR + width / 2)
    last = along + width / 2
    if (along - middle > FAR) marks.push(line('dimension', [spot(middle, 0), spot(along - width / 2, side * beside)]))
    marks.push(words('dimension', spot(along, side * beside + (side === up ? 0 : FIGURE * size * side)), text, size, { turned }))
  })
  return marks
}

/** Whether a figure fits between the two strokes of what it measures. */
const hasRoom = (length: number, mm: number) => textWidth(decimal(length), TEXT.dimension) + 2 * AIR <= length * mm

/** Whether most of the figures of a chain have their own place. The others would only be a blot at a small scale. */
export function isReadable(stops: readonly number[], mm: number): boolean {
  const lengths = stops.slice(1).map((stop, i) => stop - stops[i]!)
  return lengths.filter((length) => hasRoom(length, mm)).length * 2 >= lengths.length
}

/** Sorted, without the ones that are at the same place. */
export function stopsOf(stops: readonly number[]): number[] {
  return [...stops].sort((a, b) => a - b).filter((stop, i, all) => i === 0 || stop - all[i - 1]! > SMALLEST)
}
