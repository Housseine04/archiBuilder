import { decimal } from '../core/french'
import { between, printed } from './figures'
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
/** Lengths up to this are not dimensioned: no figure can be printed for them. In metres. */
export const SMALLEST = 0.005
/** Between two chains, one outside the other, without the height of the figures on both sides of a line. */
const ROW = 3

interface Place {
  /** Length of the thin lines that point towards what is measured, on the left of the direction. Negative: on the right. */
  reach: number
}

/** On paper, in millimetres. */
export interface ChainPlace extends Place {
  /** Where the distance 0 of the chain is. */
  at: Spot
  /** Length 1, along the chain. */
  direction: Spot
}

/** Along an arc, on paper. */
export interface ArcPlace extends Place {
  centre: Spot
  radius: number
  /** Where the distance 0 of the chain is, seen from the centre, in radians. */
  start: number
  /** 1 when the chain goes anticlockwise. */
  turn: 1 | -1
}

interface Shown {
  /** The lengths as they are printed, when other chains print them too. */
  figures?: readonly number[]
  /** Written once beside the chain, on the side away from what is measured. */
  note?: string
}

/** The line of a chain on paper. Distances in millimetres, `aside` to its left. */
interface Way {
  spot(along: number, aside: number): Spot
  /** Its direction at a distance, in degrees. */
  angle(along: number): number
  line(from: number, to: number): Mark
}

function straight({ at: [x, y], direction: [dx, dy] }: ChainPlace): Way {
  const spot = (along: number, aside: number): Spot => [x + dx * along - dy * aside, y + dy * along + dx * aside]
  return { spot, angle: () => degrees(Math.atan2(dy, dx)), line: (from, to) => line('dimension', [spot(from, 0), spot(to, 0)]) }
}

function curved({ centre, radius, start, turn }: ArcPlace): Way {
  const seen = (along: number) => start + (turn * along) / radius
  return {
    spot(along, aside) {
      const [angle, away] = [seen(along), radius - turn * aside]
      return [centre[0] + away * Math.cos(angle), centre[1] + away * Math.sin(angle)]
    },
    angle: (along) => degrees(seen(along)) + turn * 90,
    line(from, to) {
      const [a, b] = [seen(from), seen(to)].map(degrees).sort((p, q) => p - q) as [number, number]
      return { kind: 'arc', ink: 'dimension', centre, radius, from: a, to: b }
    },
  }
}

const degrees = (radians: number) => (radians * 180) / Math.PI

/** The same direction as figures are read: from the bottom or from the right of the sheet. */
function readable(angle: number): { turned: number; up: 1 | -1 } {
  const turned = (((angle + 180) % 360) + 360) % 360 - 180
  const isRead = turned > -90 + 1e-4 && turned <= 90 + 1e-4
  return isRead ? { turned, up: 1 } : { turned: turned > 0 ? turned - 180 : turned + 180, up: -1 }
}

/** From one chain to the next one outside it. */
export const rowOf = ({ size }: Look) => ROW + 2 * size.dimension

/** Length of the thin lines of a row of chains towards what is measured. From the second row on, a figure beside the row before may stand in front of them. */
export const strokeOf = (row: number) => (row === 0 ? 3 : 2)

/** A line of dimensions between stops given in metres. Figures that would touch its strokes are moved beside it. */
export function chain(stops: readonly number[], mm: number, place: ChainPlace | ArcPlace, look: Look = PLAIN, { figures, note }: Shown = {}): Mark[] {
  const places = stopsOf(stops)
  if (places.length < 2) return []
  const { font, size: { dimension: size }, dimensions: { ends, unit } } = look
  const { reach } = place
  const way = 'centre' in place ? curved(place) : straight(place)

  const past = ends === 'tick' ? PAST : 0
  const marks: Mark[] = [way.line(places[0]! * mm - past, places.at(-1)! * mm + past)]
  for (const stop of places) marks.push(line('dimension', [way.spot(stop * mm, -Math.sign(reach || 1) * PAST), way.spot(stop * mm, reach)]))
  marks.push(...endMarks(places.map((stop) => stop * mm), ends, look.texts, way.spot))
  // A figure without room between its two strokes stands beside the chain, on the side away from what is measured:
  // past the ends of the strokes, and past the other figures when they are on that side.
  const side = -Math.sign(reach || 1)
  let last = -Infinity
  const writeBeside = (text: string, wanted: number, above = 0): void => {
    const width = textWidth(text, size, { font })
    const along = Math.max(wanted, last + airOf(look) + width / 2)
    last = along + width / 2
    const { turned, up } = readable(way.angle(along))
    const beside = side === up ? GAP + FIGURE * size + Math.max(PAST / 2, belowOf(size, font) - TOUCH) + above : PAST + PAST / 2
    if (along - wanted > FAR) marks.push(line('dimension', [way.spot(wanted, 0), way.spot(along - width / 2, side * beside)]))
    marks.push(words('dimension', way.spot(along, side * beside + (side === up ? 0 : FIGURE * size * side)), text, size, { turned, font }))
  }
  const lengths = figures ?? figuresOf(places)
  places.slice(1).forEach((end, i) => {
    const [from, text] = [places[i]!, figureOf(lengths[i]!, unit)]
    const middle = ((from + end) / 2) * mm
    if (!hasRoom(lengths[i]!, (end - from) * mm, look)) return writeBeside(text, middle)
    const { turned, up } = readable(way.angle(middle))
    marks.push(words('dimension', way.spot(middle, GAP * up), text, size, { turned, font }))
  })
  if (note) writeBeside(note, ((places[0]! + places.at(-1)!) / 2) * mm, PAST)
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

/** The lengths of a chain as they are printed, when no other chain prints them. */
const figuresOf = (places: readonly number[]) => printed(between(places))

/** Whether a figure fits between the two strokes of what it measures, on paper. */
const hasRoom = (figure: number, length: number, look: Look) =>
  textWidth(figureOf(figure, look.dimensions.unit), look.size.dimension, look) + 2 * airOf(look) <= length

/** Whether most of the figures of a chain have their own place. The others would only be a blot at a small scale. */
export function isReadable(stops: readonly number[], mm: number, look: Look = PLAIN, figures?: readonly number[]): boolean {
  const lengths = figures ?? figuresOf(stops)
  return lengths.filter((length, i) => hasRoom(length, (stops[i + 1]! - stops[i]!) * mm, look)).length * 2 >= lengths.length
}

/** Sorted, without the ones that are at the same place. Both ends stay. */
export function stopsOf(stops: readonly number[]): number[] {
  const sorted = [...stops].sort((a, b) => a - b)
  const kept = sorted.slice(0, 1)
  for (const stop of sorted) {
    if (stop - kept.at(-1)! > SMALLEST) kept.push(stop)
    else if (stop === sorted.at(-1) && kept.length > 1) kept[kept.length - 1] = stop
  }
  return kept
}
