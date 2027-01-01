import { decimal } from '../core/french'
import { between, printed } from './figures'
import { PLAIN, type Look } from './look'
import { belowOf, line, ringsOf, words } from './paper'
import type { Ground } from './place'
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
  /** Stops that depend on a value that nobody has given yet: the lengths that begin or end there are not known. */
  open?: readonly number[]
  /** Stops from which only the length on one side is not known: 1 towards the end of the chain, -1 towards its start. */
  openTowards?: readonly { at: number; way: 1 | -1 }[]
  /** What the figures have to stay clear of. */
  ground?: Ground
}

/** What is written for a length that is not known yet. */
const UNKNOWN = '?'
/** On paper: the steps in which a figure looks for a free place along its chain, and how far it may go from it. */
const TRY = 1
const FARTHEST = 16
const PAPER = '#ffffff'

/** The line of a chain on paper. Distances in millimetres, `aside` to its left. */
interface Track {
  spot(along: number, aside: number): Spot
  /** Its direction at a distance, in degrees. */
  angle(along: number): number
  line(from: number, to: number): Mark
}

function straight({ at: [x, y], direction: [dx, dy] }: ChainPlace): Track {
  const spot = (along: number, aside: number): Spot => [x + dx * along - dy * aside, y + dy * along + dx * aside]
  return { spot, angle: () => degrees(Math.atan2(dy, dx)), line: (from, to) => line('dimension', [spot(from, 0), spot(to, 0)]) }
}

function curved({ centre, radius, start, turn }: ArcPlace): Track {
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

/** A line of dimensions between stops given in metres. Figures that would touch its strokes, or what is drawn there, are moved beside it. */
export function chain(stops: readonly number[], mm: number, place: ChainPlace | ArcPlace, look: Look = PLAIN, { figures, note, open = [], openTowards = [], ground }: Shown = {}): Mark[] {
  const places = stopsOf(stops)
  if (places.length < 2) return []
  const { font, size: { dimension: size }, dimensions: { ends, unit } } = look
  const { reach } = place
  const track = 'centre' in place ? curved(place) : straight(place)

  const past = ends === 'tick' ? PAST : 0
  const marks: Mark[] = [track.line(places[0]! * mm - past, places.at(-1)! * mm + past)]
  for (const stop of places) marks.push(line('dimension', [track.spot(stop * mm, -Math.sign(reach || 1) * PAST), track.spot(stop * mm, reach)]))
  marks.push(...endMarks(places.map((stop) => stop * mm), ends, look.texts, track.spot))
  // A figure without room between its two strokes stands beside the chain, on the side away from what is measured:
  // past the ends of the strokes, and past the other figures when they are on that side.
  const side = -Math.sign(reach || 1)
  const asideOf = (up: 1 | -1, above: number) => side * (side === up ? GAP + FIGURE * size + Math.max(PAST / 2, belowOf(size, font) - TOUCH) + above : PAST + PAST / 2)
  let last = -Infinity
  const write = (text: string, ink: 'dimension' | 'incomplete', middle: number, room: number, above = 0): void => {
    const width = textWidth(text, size, { font })
    const wayAt = (isBeside: boolean) => (along: number): Way => {
      const { turned, up } = readable(track.angle(along))
      const aside = isBeside ? asideOf(up, above) + (side === up ? 0 : FIGURE * size * side) : GAP * up
      return { along, isBeside, figure: words(ink, track.spot(along, aside), text, size, { turned, font }), foot: isBeside ? asideOf(up, above) : 0 }
    }
    const [onLine, beside] = [wayAt(false), wayAt(true)]
    const spare = room - width - 2 * airOf(look)
    const first = Math.max(middle, last + airOf(look) + width / 2)
    // Along its line, then beside it, as near as possible to the middle of what it measures.
    const others = (): Way[] => [
      ...(spare >= 0 ? around(middle, spare / 2).map(onLine) : []),
      ...[first, ...around(middle, FARTHEST).filter((along) => along - width / 2 >= last + airOf(look))].map(beside),
    ]
    const wanted = spare >= 0 ? onLine(middle) : beside(first)
    const { along, isBeside, figure, foot, isClear } = ground ? clearest(wanted, others, ground) : { ...wanted, isClear: true }
    if (isBeside) last = along + width / 2
    if (isBeside && Math.abs(along - middle) > FAR) marks.push(line('dimension', [track.spot(middle, 0), track.spot(along - (Math.sign(along - middle) * width) / 2, foot)]))
    // Where nothing is free, the lines of the drawing stop around the figure.
    if (!isClear) marks.push({ kind: 'area', ink: 'dimension', rings: [ringsOf(figure)[0]!.points], colour: PAPER })
    marks.push(figure)
  }
  const lengths = figures ?? figuresOf(places)
  const opening = (way: 1 | -1) => openTowards.flatMap((one) => (one.way === way ? [one.at] : []))
  places.slice(1).forEach((end, i) => {
    const from = places[i]!
    const isKnown = !isOneOf([...open, ...opening(1)], from) && !isOneOf([...open, ...opening(-1)], end)
    write(isKnown ? figureOf(lengths[i]!, unit) : UNKNOWN, isKnown ? 'dimension' : 'incomplete', ((from + end) / 2) * mm, (end - from) * mm)
  })
  if (note) write(note, 'dimension', ((places[0]! + places.at(-1)!) / 2) * mm, 0, PAST)
  return marks
}

type Text = Extract<Mark, { kind: 'text' }>

/** One way to write a figure: where its middle is along the chain, on the line or beside it, and how far from the line its foot is. */
interface Way {
  along: number
  isBeside: boolean
  figure: Text
  foot: number
}

const isOneOf = (stops: readonly number[], at: number) => stops.some((stop) => Math.abs(stop - at) <= SMALLEST)

/** Places on both sides of one, the nearest first. */
const around = (middle: number, most: number): number[] =>
  Array.from({ length: Math.floor(most / TRY) }, (_, i) => [middle + (i + 1) * TRY, middle - (i + 1) * TRY]).flat()

/** The first way in which a figure covers nothing, or else the one in which it covers the least. */
function clearest(wanted: Way, others: () => Way[], ground: Ground): Way & { isClear: boolean } {
  let [best, weight] = [wanted, underText(wanted.figure, ground)]
  for (const way of weight > 0 ? others() : []) {
    const own = underText(way.figure, ground)
    if (own < weight) [best, weight] = [way, own]
    if (weight === 0) break
  }
  return { ...best, isClear: weight === 0 }
}

/** The weight of what lies under a text, whatever its direction. */
function underText(text: Text, ground: Ground): number {
  const [a, b, c, d] = ringsOf(text)[0]!.points as [Spot, Spot, Spot, Spot]
  return [0, 0.5, 1].reduce((total, by) => total + ground.along(partWay(a, d, by), partWay(b, c, by)), 0)
}

const partWay = (a: Spot, b: Spot, by: number): Spot => [a[0] + (b[0] - a[0]) * by, a[1] + (b[1] - a[1]) * by]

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
