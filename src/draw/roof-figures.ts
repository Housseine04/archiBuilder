import type { Point } from '../core/types'
import type { Polygon } from '../plan'
import type { RoofLine } from '../roofs'
import { chain, isReadable, rowOf, stopsOf, strokeOf } from './chain'
import type { Look } from './look'
import { boxOf, line, words, type Box } from './paper'
import { bestPlace, fits, placesIn, type Ground } from './place'
import type { PlanRoof } from './seen-roofs'
import type { Mark, Spot } from './types'

/** On paper, in millimetres. */
const ARROW = { lengths: [7, 5, 4], head: 2, half: 0.6, step: 0.5 }
const FROM_ROOF = 8
/** The edge of a lower roof is not measured when it is nearer than this to something that is. */
const APART = 6

/** An arc turns less than this at each of its steps, in radians. */
const ROUND = Math.PI / 6

/** A height, with the line along which it is written. */
export interface HeightAlong {
  height: number
  from: Point
  to: Point
  /** When it is the height of `from` only. */
  isEnd: boolean
}

/** For each height at which a ridge, a break or an edge is level, the longest line there. Then the heights at the ends of the lines that are not level, where nothing else gives them. */
export function heightsOf({ built: { lines } }: PlanRoof): HeightAlong[] {
  const lengthOf = ({ from, to }: RoofLine) => Math.hypot(to[0] - from[0], to[1] - from[1])
  const sorted = lines.filter(({ kind }) => kind !== 'step').toSorted((a, b) => lengthOf(b) - lengthOf(a))
  const given = new Map<string, HeightAlong>()
  const give = (key: string, found: HeightAlong) => { if (!given.has(key)) given.set(key, found) }
  const isLevel = ({ from, to }: RoofLine) => Math.abs(from[2] - to[2]) <= 1e-4
  const keyOf = (isEaves: boolean, height: number) => `${isEaves} ${height.toFixed(2)}`
  for (const line of sorted.filter(isLevel)) give(keyOf(line.kind === 'eaves', line.from[2]), { height: line.from[2], from: pointOf(line.from), to: pointOf(line.to), isEnd: false })
  for (const kind of ['hip', 'verge']) {
    for (const line of sorted.filter((one) => one.kind === kind && !isLevel(one))) {
      for (const [from, to] of [[line.from, line.to], [line.to, line.from]] as const) {
        if (given.has(keyOf(true, from[2])) || isOnArc(lines, from)) continue
        give(keyOf(false, from[2]), { height: from[2], from: pointOf(from), to: pointOf(to), isEnd: true })
      }
    }
  }
  return [...given.values()]
}

const pointOf = ([x, y]: RoofLine['from']): Point => [x, y]

/** Whether a place is only a step of a round edge. */
function isOnArc(lines: readonly RoofLine[], [x, y]: RoofLine['from']): boolean {
  const isHere = (spot: RoofLine['from']) => Math.hypot(spot[0] - x, spot[1] - y) < 1e-6
  const ways = lines.flatMap(({ from, to }) => (isHere(from) ? [to] : isHere(to) ? [from] : [])).map((end) => Math.atan2(end[1] - y, end[0] - x))
  return ways.length === 2 && Math.abs(Math.PI - Math.abs(ways[0]! - ways[1]!)) < ROUND
}

export const middleOf = ({ outer }: Polygon): Spot => {
  const { minX, minY, maxX, maxY } = boxOf([line('edge', outer)])
  return [(minX + maxX) / 2, (minY + maxY) / 2]
}

/** An arrow down the slope with its angle, where the slope is free. Left out when it has no room. */
export function slopeArrow(slope: Polygon, rise: Point, angle: number, ground: Ground, { font, size: { label: size } }: Look): Mark[] {
  const steepness = Math.hypot(...rise)
  const [dx, dy] = [-rise[0] / steepness, -rise[1] / steepness]
  const text = `${String(Math.round(angle * 10) / 10).replace('.', ',')}°`
  const marksAt = ([x, y]: Spot, length: number): Mark[] => {
    const at = (along: number, aside: number): Spot => [x + dx * along - dy * aside, y + dy * along + dx * aside]
    const [end, back] = [length / 2, length / 2 - ARROW.head]
    // The figure stays level, on the right of an upright arrow and above a level one.
    const isUpright = Math.abs(dy) > Math.abs(dx)
    return [
      line('level', [at(-end, 0), at(back, 0)]),
      { kind: 'area', ink: 'level', rings: [[at(end, 0), at(back, ARROW.half), at(back, -ARROW.half)]] },
      words('level', isUpright ? [x + ARROW.half + 0.8, y - size * 0.36] : [x, y + ARROW.half + 0.8], text, size, { align: isUpright ? 'left' : 'centre', font }),
    ]
  }
  const box = boxOf([line('edge', slope.outer)])
  for (const length of ARROW.lengths) {
    const found = bestPlace(placesIn(box, ARROW.step), middleOf(slope), (spot) => {
      const own = boxOf(marksAt(spot, length))
      return fits(own, slope) && ground.under(own) === 0 ? 0 : null
    }, 1)
    if (found) return marksAt(found.place, length)
  }
  return []
}

/** The whole size of the roofs, and where their walls and their ridges are, under the drawing and on its left. `flat` are the flat roofs, with the parapets around them. */
export function roofSizes(roofs: readonly PlanRoof[], flat: readonly Polygon[], mm: number, { minX, minY }: Box, look: Look): Mark[] {
  const ends = roofs.flatMap(({ edges }) => edges.flatMap(({ from, to }) => [from, to]))
  const others = flat.flatMap(({ outer }) => outer)
  const rows = (axis: 0 | 1): number[][] => {
    const all = ends.map((spot) => spot[axis])
    const walls = roofs.flatMap(({ roof }) => roof.outline.points.map((point) => point[axis]))
    const ridges = roofs.flatMap(({ built }) => built.lines.filter(({ kind, from, to }) => kind === 'ridge' && Math.abs(from[axis] - to[axis]) < 1e-6).map(({ from }) => from[axis]))
    const beside = others.map((point) => point[axis])
    const endsOf = (stops: number[]) => (stops.length > 0 ? [Math.min(...stops), Math.max(...stops)] : [])
    const whole = endsOf([...all, ...beside])
    const main = [...whole, ...walls, ...ridges, ...endsOf(all)]
    const detail = [...main, ...endsOf(beside).filter((stop) => main.every((other) => Math.abs(stop - other) * mm > APART))]
    return isReadable(stopsOf(detail), mm, look) ? [detail, whole] : [whole]
  }
  const along = (axis: 0 | 1) => rows(axis).filter((stops, i, list) => i === 0 || stopsOf(stops).length !== stopsOf(list[0]!).length).flatMap((stops, i) => {
    const [away, start] = [FROM_ROOF + i * rowOf(look), Math.min(...stops)]
    const own = stops.map((stop) => stop - start)
    return axis === 0
      ? chain(own, mm, { at: [start * mm, minY - away], direction: [1, 0], reach: strokeOf(i) }, look)
      : chain(own, mm, { at: [minX - away, start * mm], direction: [0, 1], reach: -strokeOf(i) }, look)
  })
  return [...along(0), ...along(1)]
}
