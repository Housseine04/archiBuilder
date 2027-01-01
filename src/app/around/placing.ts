import { middleOf } from '../../around/building'
import { changed } from '../../around/changes'
import { fromProject } from '../../around/frame'
import { isHidden } from '../../around/heights'
import type { Extract } from '../../around/types'
import type { Id, Point, Surroundings } from '../../core/types'
import { contains, type Polygon } from '../../plan/polygon'
import { ALIGN, ROUND } from './constants'

/** Where the building stands on the plan of the site, whose axes are those of the extract: east and north, in metres. */
export interface Placement {
  at: Point
  /** Direction of north in the project, in degrees. */
  north: number
}

export type Grip = 'move' | 'turn'

/** What a gesture makes of the building. Nothing else ever moves. */
export interface Placing {
  grip: Grip
  to: Placement
  /** How far its middle went, in metres. */
  moved: number
  /** Anticlockwise, in degrees. */
  turned: number
  /** The wall of a neighbour that it became parallel to. */
  along: [Point, Point] | null
}

const RAD = Math.PI / 180
const round = (value: number, step: number) => Math.round(value / step) * step
const clean = (value: number) => Math.round(value * 1e6) / 1e6
/** Between −180 and 180. */
const turnOf = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180

export const standing = (footprint: readonly Polygon[], { at, north }: Placement): Polygon[] => {
  const place = fromProject(at, north)
  return footprint.map(({ outer, holes }) => ({ outer: outer.map(place), holes: holes.map((hole) => hole.map(place)) }))
}

export const middleAt = (footprint: readonly Polygon[], { at, north }: Placement): Point => fromProject(at, north)(middleOf(footprint))

/** Where its turning handle is: on its own axis, `away` beyond its farthest corner. */
export function handleOf(footprint: readonly Polygon[], placement: Placement, away: number): Point {
  const [x, y] = middleOf(footprint)
  const top = Math.max(...footprint.flatMap(({ outer }) => outer.map((point) => point[1])), y)
  return fromProject(placement.at, placement.north)([x, top + away])
}

/** What the hand takes: the handle before the building under it. */
export function gripAt(at: Point, footprint: readonly Polygon[], placement: Placement, away: number, reach: number): Grip | null {
  const [hx, hy] = handleOf(footprint, placement, away)
  if (Math.hypot(at[0] - hx, at[1] - hy) <= reach) return 'turn'
  return standing(footprint, placement).some((part) => contains(part, at, reach / 2)) ? 'move' : null
}

/** Turned around its middle, which stays where it is. */
export function turned(footprint: readonly Polygon[], from: Placement, north: number): Placement {
  const [x, y] = middleAt(footprint, from)
  const [dx, dy] = fromProject([0, 0], north)(middleOf(footprint))
  return { at: [clean(x - dx), clean(y - dy)], north: clean(((north % 360) + 360) % 360) }
}

export function movedTo(from: Placement, hand: Point, now: Point): Placing {
  const by: Point = [round(now[0] - hand[0], ROUND.length), round(now[1] - hand[1], ROUND.length)]
  const to = { at: [clean(from.at[0] + by[0]), clean(from.at[1] + by[1])] as Point, north: from.north }
  return { grip: 'move', to, moved: Math.hypot(...by), turned: 0, along: null }
}

/** The side of the building follows the hand around its middle. It stops parallel to a wall nearby, unless `isFree`. */
export function turnedTo(footprint: readonly Polygon[], from: Placement, hand: Point, now: Point, walls: ReadonlyArray<[Point, Point]>, isFree = false): Placing {
  const [x, y] = middleAt(footprint, from)
  const angle = ([px, py]: Point) => Math.atan2(py - y, px - x) / RAD
  const by = turnOf(angle(now) - angle(hand))
  const along = isFree ? null : parallel(footprint, from, by, walls)
  const north = along ? from.north - along.by : round(from.north - by, ROUND.angle)
  const to = turned(footprint, from, north)
  return { grip: 'turn', to, moved: 0, turned: turnOf(from.north - north), along: along?.wall ?? null }
}

/** The wall whose direction is nearest to the longest side of the turned building, and the turn that makes them parallel. */
function parallel(footprint: readonly Polygon[], from: Placement, by: number, walls: ReadonlyArray<[Point, Point]>): { by: number; wall: [Point, Point] } | null {
  const own = sidesOf(footprint).sort((a, b) => lengthOf(b) - lengthOf(a))[0]
  if (!own) return null
  const side = directionOf(own) + 90 - from.north + by
  let best: { by: number; wall: [Point, Point] } | null = null
  for (const wall of walls) {
    // A wall and the one at its corner say the same.
    const gap = ((((directionOf(wall) - side + 45) % 90) + 90) % 90) - 45
    if (Math.abs(gap) < ALIGN.angle && (!best || Math.abs(gap) < Math.abs(best.by - by) - 1e-6)) best = { by: by + gap, wall }
  }
  return best
}

const lengthOf = ([[ax, ay], [bx, by]]: [Point, Point]) => Math.hypot(bx - ax, by - ay)
const directionOf = ([[ax, ay], [bx, by]]: [Point, Point]) => Math.atan2(by - ay, bx - ax) / RAD
const sidesOf = (polygons: readonly Polygon[]) => polygons.flatMap(({ outer }) => outer.map((a, i): [Point, Point] => [a, outer[(i + 1) % outer.length]!]))

/** The walls that the building can be parallel to: long enough, around it, and not those of a hidden neighbour. Nearest first. */
export function wallsAround(extract: Extract, around: Surroundings, [x, y]: Point): Array<[Point, Point]> {
  const gap = ([[ax, ay], [bx, by]]: [Point, Point]) => Math.hypot((ax + bx) / 2 - x, (ay + by) / 2 - y)
  return changed(extract, around).neighbours.filter(({ id }) => !isHidden(around, id)).flatMap(({ footprint }) => sidesOf(footprint))
    .filter((side) => lengthOf(side) >= ALIGN.shortest && gap(side) < ALIGN.near).sort((a, b) => gap(a) - gap(b))
}

/** The neighbour or the tree under the hand, where the architect put it, hidden ones included. The smallest wins, as one can stand inside another. */
export function thingAt(extract: Extract, around: Surroundings, at: Point, reach: number): Id | null {
  const { neighbours, trees } = changed(extract, around)
  const tree = trees.find((one) => Math.hypot(one.at[0] - at[0], one.at[1] - at[1]) < Math.max(reach, 1))
  if (tree) return tree.id
  const size = ({ outer }: Polygon) => Math.max(...outer.map(([x]) => x)) - Math.min(...outer.map(([x]) => x))
  const found = neighbours.flatMap(({ id, footprint }) => footprint.filter((part) => contains(part, at)).map((part) => ({ id, size: size(part) })))
  return found.sort((a, b) => a.size - b.size)[0]?.id ?? null
}
