import type { Dig, Point, Project } from '../../core/types'
import { partsOf } from '../../draw/region'
import { readDig } from '../../ground/digs'
import { heightOn } from '../../ground/plane'
import { highestOf, landAlong } from '../../ground/surface'
import type { Cut, Plane, Surface } from '../../ground/types'
import { boxOf, contains } from '../../plan/polygon'
import { clearOf } from './plan'

/** The signs of a slope: its upper edge, and the ticks that go down from it. */
export interface Slope {
  top: Point[][]
  /** From the top downwards, along the steepest way. */
  ticks: Array<readonly [Point, Point]>
}

/** Far enough to cross any slope, in metres. */
const FAR = 1000
/** Two places of the upper edge further apart than this many ticks are not joined: something stands between them. */
const APART = 1.6

/** The sloping sides of a dig, as they meet the land. `spacing` is between two ticks, in metres. */
export function slopesOf(project: Project, dig: Dig, surface: Surface, spacing: number): Slope[] {
  const clear = clearOf(project, dig)
  return readDig(project, dig, highestOf(surface) + 1).cuts
    .filter((cut) => isBank(cut) && !(clear && contains(clear, insideOf(cut))))
    .map((cut) => slopeOf(cut, surface, spacing))
}

const isBank = ({ bottom: [a, b] }: Cut) => Math.hypot(a, b) > 1e-9

/** A place inside a convex part of a dig. */
function insideOf({ polygon: { outer } }: Cut): Point {
  const sum = outer.reduce(([x, y], at): Point => [x + at[0], y + at[1]], [0, 0] as Point)
  return [sum[0] / outer.length, sum[1] / outer.length]
}

function slopeOf({ polygon, bottom }: Cut, surface: Surface, spacing: number): Slope {
  const [a, b] = bottom
  const steep = Math.hypot(a, b)
  const up: Point = [a / steep, b / steep]
  const along: Point = [-up[1], up[0]]
  const { minX, minY, maxX, maxY } = boxOf(polygon.outer.map(([x, y]): Point => [x * along[0] + y * along[1], x * up[0] + y * up[1]]))
  const count = Math.max(1, Math.round((maxX - minX) / spacing))
  const tops: Point[][] = [[]]
  const ticks: Slope['ticks'] = []
  // Half a step inside both ends, so that the ticks of two slopes do not meet in their corner.
  for (let i = 0; i < count; i++) {
    const s = minX + ((i + 0.5) * (maxX - minX)) / count
    const at = (t: number): Point => [along[0] * s + up[0] * t, along[1] * s + up[1] * t]
    const [part] = partsOf([at(Math.max(minY, -FAR)), at(Math.min(maxY, FAR))], [polygon], 'inside')
    const top = part && topOf(part[0]!, part.at(-1)!, bottom, surface)
    if (!part || !top) continue
    ticks.push([top, part[0]!])
    const last = tops.at(-1)!
    const before = last.at(-1)
    if (before && Math.hypot(top[0] - before[0], top[1] - before[1]) > spacing * APART * Math.SQRT2) tops.push([top])
    else last.push(top)
  }
  return { top: tops.filter((line) => line.length > 1), ticks }
}

/** Where a slope that rises from one place to another one comes out of the land. Null when it is above it from the start. */
function topOf(from: Point, to: Point, slope: Plane, surface: Surface): Point | null {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  const at = (distance: number): Point => [from[0] + ((to[0] - from[0]) * distance) / length, from[1] + ((to[1] - from[1]) * distance) / length]
  for (const { from: [start, low], to: [end, high] } of landAlong(surface, from, to)) {
    const [before, after] = [heightOn(slope, at(start)) - low, heightOn(slope, at(end)) - high]
    if (start === 0 && before >= 0) return null
    if (after >= 0) return at(start + ((end - start) * -before) / (after - before))
  }
  return to
}
