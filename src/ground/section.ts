import type { Point, SectionLine } from '../core/types'
import { across, type View } from '../draw/faces'
import { partsOf } from '../draw/region'
import { viewOf } from '../draw/section-plane'
import type { Polygon } from '../plan/polygon'
import { UNDER } from './constants'
import { levelAt, levelled, outlined, type Band } from './strips'
import { lowestOf, type Stretch } from './surface'
import { crossedBy, linesOf, straightened, topAlong, type Crossed } from './top'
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
  const held = crossedBy(terrain.walls, from, to)
  const start = across(view)(from)
  const placed = ([distance, height]: readonly [number, number]): Point => [start + distance, height]
  const drawn = (polygons: readonly Polygon[]) => polygons.map(({ outer, holes }): Polygon => ({ outer: outer.map(placed), holes: holes.map((ring) => ring.map(placed)) }))
  // Over the land, and over the slopes that go on above it.
  const sky = [...land, ...cuts, ...held].reduce((most, { from, to }) => Math.max(most, from[1], to[1]), low) + 1
  const spaceOf = (cut: Crossed<Cut>): Band => ({ low: cut, high: levelled(cut, Math.min(sky, cut.of.high)) })
  return {
    earth: drawn(outlined(land.map((high) => ({ low: levelled(high, low), high })), cuts.map(spaceOf))),
    walls: drawn(outlined(
      held.map((wall) => ({ low: wall, high: levelled(wall, sky) })),
      [...land.map((one) => ({ low: one, high: levelled(one, sky) })), ...cuts.filter(({ of }) => of.by !== 'dig').map(spaceOf)],
    )),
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
