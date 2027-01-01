import type { Point, SectionLine } from '../core/types'
import { across, type View } from '../draw/faces'
import { partsOf, region } from '../draw/region'
import { viewOf } from '../draw/section-plane'
import type { Polygon } from '../plan/polygon'
import { UNDER } from './constants'
import { lowestOf, type Stretch } from './surface'
import { crossedBy, levelAt, linesOf, straightened, topAlong, type Crossed } from './top'
import type { Cut, GroundSection, Terrain } from './types'

/** Further than any plot, in metres. */
const FAR = 10_000

/** The ground that a vertical plane cuts. `low` is where the drawing stops under it. */
export function groundSection(terrain: Terrain, section: SectionLine, low = lowOf(terrain)): GroundSection {
  const view = viewOf(section)
  const [[ax, ay], [dx, dy]] = [section.from, view.right]
  const plane: Point[] = [[ax - dx * FAR, ay - dy * FAR], [ax + dx * FAR, ay + dy * FAR]]
  const parts = partsOf(plane, [terrain.outline], 'inside').map((part) => partOf(terrain, view, part[0]!, part.at(-1)!, low))
  return { earth: parts.flatMap(({ earth }) => earth), walls: parts.flatMap(({ walls }) => walls), top: parts.flatMap(({ top }) => top), before: parts.flatMap(({ before }) => before) }
}

/** Under everything that stands in the ground. */
export function lowOf({ surface, cuts }: Terrain): number {
  const lowest = cuts.flatMap(({ polygon, bottom: [a, b, c] }) => polygon.outer.map(([x, y]) => a * x + b * y + c))
  return lowest.reduce((least, z) => Math.min(least, z), lowestOf(surface)) - UNDER
}

function partOf(terrain: Terrain, view: View, from: Point, to: Point, low: number): GroundSection {
  const { top, land, cuts } = topAlong(terrain, from, to)
  const start = across(view)(from)
  const placed = ([distance, height]: readonly [number, number]): Point => [start + distance, height]
  const line = [land[0]!.from, ...land.flatMap((one, i) => (i > 0 && one.from[1] !== land[i - 1]!.to[1] ? [one.from, one.to] : [one.to]))].map(placed)
  const [left, right] = [line[0]!, line.at(-1)!]
  const sky = Math.max(...line.map(([, z]) => z)) + 1
  const above = (crossed: Crossed<unknown>, high: number): Polygon => {
    const [a, b] = [placed(crossed.from), placed(crossed.to)]
    return { outer: [a, b, [b[0], high], [a[0], high]], holes: [] }
  }
  const isReal = ({ from, to, of }: Crossed<Cut>) => to[0] - from[0] > 1e-6 && of.high > Math.min(from[1], to[1])
  const taken = cuts.filter(isReal).map((cut) => above(cut, Math.min(sky, cut.of.high)))
  const land2d: Polygon = { outer: [[left[0], low], [right[0], low], ...line.toReversed()], holes: [] }
  const overLand: Polygon = { outer: [...line, [right[0], sky + 1], [left[0], sky + 1]], holes: [] }
  const built = cuts.filter((cut) => cut.of.by !== 'dig' && isReal(cut)).map((cut) => above(cut, Math.min(sky, cut.of.high)))
  return {
    earth: region([land2d], taken),
    walls: region(crossedBy(terrain.walls, from, to).map((wall) => above(wall, sky)), [overLand, ...built]),
    top: linesOf(top).map(({ kind, points }) => ({ kind, points: points.map(placed) })),
    before: beforeOf(top, land).map((points) => straightened(points).map(placed)),
  }
}

/** The land where the top of the ground is no longer the land itself. */
function beforeOf(top: ReturnType<typeof topAlong>['top'], land: readonly Stretch[]): Point[][] {
  const lines: Point[][] = []
  for (const { kind, from: [start], to: [end] } of top) {
    if (kind === 'given' || kind === 'extended') continue
    const own = land.find((one) => one.from[0] <= (start + end) / 2 && one.to[0] >= (start + end) / 2)!
    const part: [Point, Point] = [[start, levelAt(own, start)], [end, levelAt(own, end)]]
    const last = lines.at(-1)
    if (last && Math.hypot(last.at(-1)![0] - part[0][0], last.at(-1)![1] - part[0][1]) < 1e-5) last.push(part[1])
    else lines.push(part)
  }
  return lines
}
