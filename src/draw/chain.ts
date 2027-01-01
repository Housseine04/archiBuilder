import { decimal } from '../core/french'
import { PLAIN, type Look } from './look'
import { belowOf, line, words } from './paper'
import { textWidth } from './text'
import type { Mark, Spot } from './types'

/** Sizes on paper, in millimetres. */
const TICK = 1.1
const PAST = 1
const GAP = 0.7
/** Ends of dimension lines, for letters of the usual size. They grow with them. */
const ARROW = { length: 2.2, half: 0.36 }
const DOT = 0.55
/** Height of a figure, as a part of its size. */
const FIGURE = 0.72
/** Between two figures, and between a figure and the strokes on both sides of it. Large letters need more. */
const AIR = 0.8
/** The tail of a comma may come this close to the figure under it. */
const TOUCH = 0.03
const airOf = ({ texts }: Look) => AIR * Math.max(1, texts)
/** A figure moved further than this along its chain is led back to what it measures. */
const FAR = 1.5
/** Lengths under this are not dimensioned: they come from rounding. In metres. */
const SMALLEST = 0.002
/** Between two chains, one outside the other, without the height of the figures on both sides of a line. */
const ROW = 3

export interface ChainPlace {
  /** On paper, where the distance 0 of the chain is. */
  at: Spot
  /** Length 1, along the chain. */
  direction: Spot
  /** Length of the thin lines that point towards what is measured, on the left of the direction. Negative: on the right. */
  reach: number
}

/** From one chain to the next one outside it. */
export const rowOf = ({ size }: Look) => ROW + 2 * size.dimension

/** A line of dimensions between stops given in metres. Figures that would touch its strokes are moved beside it. */
export function chain(stops: readonly number[], mm: number, { at: [x, y], direction: [dx, dy], reach }: ChainPlace, look: Look = PLAIN): Mark[] {
  const places = stopsOf(stops)
  if (places.length < 2) return []
  const { font, size: { dimension: size }, dimensions: { ends, unit } } = look
  // Figures are read from the bottom or from the right of the sheet.
  const flips = dx < -1e-6 || (Math.abs(dx) <= 1e-6 && dy < 0)
  const up = flips ? -1 : 1
  const turned = (Math.atan2(dy * up, dx * up) * 180) / Math.PI
  const spot = (along: number, aside: number): Spot => [x + dx * along - dy * aside, y + dy * along + dx * aside]

  const past = ends === 'tick' ? PAST : 0
  const marks: Mark[] = [line('dimension', [spot(places[0]! * mm - past, 0), spot(places.at(-1)! * mm + past, 0)])]
  for (const place of places) marks.push(line('dimension', [spot(place * mm, -Math.sign(reach || 1) * PAST), spot(place * mm, reach)]))
  marks.push(...endMarks(places.map((place) => place * mm), ends, look.texts, spot))
  // A figure without room between its two strokes stands beside the chain, on the side away from what is measured:
  // past the ends of the strokes, and past the other figures when they are on that side.
  const side = -Math.sign(reach || 1)
  const beside = side === up ? GAP + FIGURE * size + Math.max(PAST / 2, belowOf(size, font) - TOUCH) : PAST + PAST / 2
  let last = -Infinity
  places.slice(1).forEach((end, i) => {
    const [from, text] = [places[i]!, figureOf(end - places[i]!, unit)]
    const width = textWidth(text, size, { font })
    const middle = ((from + end) / 2) * mm
    if (hasRoom(end - from, mm, look)) {
      marks.push(words('dimension', spot(middle, GAP * up), text, size, { turned, font }))
      return
    }
    const along = Math.max(middle, last + airOf(look) + width / 2)
    last = along + width / 2
    if (along - middle > FAR) marks.push(line('dimension', [spot(middle, 0), spot(along - width / 2, side * beside)]))
    marks.push(words('dimension', spot(along, side * beside + (side === up ? 0 : FIGURE * size * side)), text, size, { turned, font }))
  })
  return marks
}

/** The strokes, arrows or dots where the lengths of a chain begin and end. */
function endMarks(stops: readonly number[], ends: Look['dimensions']['ends'], by: number, spot: (along: number, aside: number) => Spot): Mark[] {
  const filled = (ring: Spot[]): Mark => ({ kind: 'area', ink: 'dimension', rings: [ring] })
  const dot = (at: number) => filled(Array.from({ length: 16 }, (_, i) => spot(at + DOT * by * Math.cos((i * Math.PI) / 8), DOT * by * Math.sin((i * Math.PI) / 8))))
  if (ends === 'dot') return stops.map(dot)
  if (ends === 'tick') {
    const half = (TICK * by) / 1.5
    return stops.map((at) => line('edge', [spot(at - half, -half), spot(at + half, half)]))
  }
  // Two arrows do not fit in a short length: a dot says where it ends.
  const [length, half] = [ARROW.length * by, ARROW.half * by]
  const isShort = (i: number) => stops[i + 1]! - stops[i]! < 2.5 * length
  return stops.flatMap((at, i) => {
    const [hasBefore, hasAfter] = [i > 0, i < stops.length - 1]
    if ((hasBefore && isShort(i - 1)) || (hasAfter && isShort(i))) return [dot(at)]
    const arrow = (way: number) => filled([spot(at, 0), spot(at + way * length, half), spot(at + way * length, -half)])
    return [...(hasBefore ? [arrow(-1)] : []), ...(hasAfter ? [arrow(1)] : [])]
  })
}

/** "3,05" in metres, "305" or "14,5" in centimetres. */
export const figureOf = (length: number, unit: Look['dimensions']['unit']) =>
  (unit === 'm' ? decimal(length) : String(Math.round(length * 1000) / 10).replace('.', ','))

/** Whether a figure fits between the two strokes of what it measures. */
const hasRoom = (length: number, mm: number, look: Look) =>
  textWidth(figureOf(length, look.dimensions.unit), look.size.dimension, look) + 2 * airOf(look) <= length * mm

/** Whether most of the figures of a chain have their own place. The others would only be a blot at a small scale. */
export function isReadable(stops: readonly number[], mm: number, look: Look = PLAIN): boolean {
  const lengths = stops.slice(1).map((stop, i) => stop - stops[i]!)
  return lengths.filter((length) => hasRoom(length, mm, look)).length * 2 >= lengths.length
}

/** Sorted, without the ones that are at the same place. */
export function stopsOf(stops: readonly number[]): number[] {
  return [...stops].sort((a, b) => a - b).filter((stop, i, all) => i === 0 || stop - all[i - 1]! > SMALLEST)
}
