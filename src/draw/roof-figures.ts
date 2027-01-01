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

/** For each height at which a ridge, a break or an eaves is level, the longest line there. */
export function heightsOf({ built }: PlanRoof): RoofLine[] {
  const longest = new Map<string, RoofLine>()
  const lengthOf = ({ from, to }: RoofLine) => Math.hypot(to[0] - from[0], to[1] - from[1])
  for (const edge of built.lines) {
    if (!['ridge', 'break', 'eaves'].includes(edge.kind) || Math.abs(edge.from[2] - edge.to[2]) > 1e-4) continue
    const key = `${edge.kind === 'eaves'} ${edge.from[2].toFixed(2)}`
    const before = longest.get(key)
    if (!before || lengthOf(edge) > lengthOf(before)) longest.set(key, edge)
  }
  return [...longest.values()]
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
