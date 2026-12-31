import { distanceTo, rise, segmentsOf } from './geometry'
import type { Point, Project, Wall } from './types'
import { find, layersOf, wallHeight } from './values'

/** Ends this close to each other or to a wall are joined, as in the plan. */
const JOINED = 0.01

/** One end of a wall. */
export interface WallEnd {
  wall: Wall
  side: 'start' | 'end'
  at: Point
  /** The other ends at the same point. */
  with: WallEnd[]
  /** Another wall passes here, so the ends may stop against it instead of forming a corner. */
  isOnWall: boolean
}

/** The walls around one place, and the order of their heights when several of them end there. */
interface Surroundings {
  walls: Wall[]
  order: Array<number | 'unknown'>
}

export interface Joins {
  ends: WallEnd[]
  /** What the outline of a wall depends on besides itself: what surrounds its ends, and the ends of the walls that it meets. */
  around: Surroundings[]
}

export const thicknessOf = (project: Project, wall: Wall) =>
  layersOf(project, find(project.assemblies, wall.assembly)).reduce((sum, { thickness }) => sum + (thickness ?? 0), 0)

/** How the walls of one storey meet. */
export function joinsOf(project: Project, walls: Wall[]): Map<Wall, Joins> {
  // Beyond twice the greatest thickness, a wall cannot take part in the way an end is cut.
  const reach = 2 * Math.max(0, ...walls.map((wall) => thicknessOf(project, wall))) + JOINED
  const placed = walls.map((wall) => {
    const { points } = wall.path
    const ends = (['start', 'end'] as const).flatMap((side): WallEnd[] => {
      const at = points.at(side === 'start' ? 0 : -1)
      return at ? [{ wall, side, at, with: [], isOnWall: false }] : []
    })
    const margin = reach + Math.max(0, ...(wall.path.bulges ? segmentsOf(wall.path, false).map(rise) : []))
    const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]
    const [left, right, low, high] = [Math.min(...xs) - margin, Math.max(...xs) + margin, Math.min(...ys) - margin, Math.max(...ys) + margin]
    return { wall, ends, left, right, low, high }
  })

  const endsNear = (other: (typeof placed)[0], end: WallEnd) => other.ends.some((one) => gap(one, end) <= reach)
  const surroundings = new Map<WallEnd, { near: typeof placed } & Surroundings>()
  for (const { ends } of placed) {
    for (const end of ends) {
      const [x, y] = end.at
      const near = placed.filter((other) =>
        x >= other.left && x <= other.right && y >= other.low && y <= other.high && distanceTo(other.wall.path, end.at) <= reach)
      const [ending, passing] = [near.filter((other) => endsNear(other, end)), near.filter((other) => !endsNear(other, end))]
      end.isOnWall = passing.some((other) => distanceTo(other.wall.path, end.at) <= thicknessOf(project, other.wall) + JOINED)
      for (const one of near.flatMap((other) => other.ends)) if (one !== end && gap(one, end) <= JOINED) end.with.push(one)
      surroundings.set(end, { near, walls: near.map(({ wall }) => wall), order: ending.length < 3 ? [] : ranks(ending.map(({ wall }) => wallHeight(project, wall))) })
    }
  }
  return new Map(placed.map(({ wall, ends }) => {
    // The walls that it meets are cut at their own ends, which moves the end of this one when they are close.
    const close = ends.flatMap((end) => [end, ...surroundings.get(end)!.near.flatMap((other) => other.ends.filter((one) => gap(one, end) <= 1.5 * reach))])
    return [wall, { ends, around: [...new Set(close)].map((end) => surroundings.get(end)!) }]
  }))
}

const gap = (a: WallEnd, b: WallEnd) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1])

/** Only the order of the heights counts, so a higher storey changes nothing. */
function ranks(heights: Array<number | undefined>): Array<number | 'unknown'> {
  const order = [...new Set(heights)].sort((a, b) => (a ?? 0) - (b ?? 0))
  return heights.map((height) => (height === undefined ? 'unknown' : order.indexOf(height)))
}
