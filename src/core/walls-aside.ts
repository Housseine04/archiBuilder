import { lengthOf } from './geometry'
import { cornerOf, sidesOf } from './sides'
import type { Side } from './sides'
import type { Id, Opening, Path, Point, Project, Wall } from './types'
import { clean, given, resolve } from './values'
import { cleaned, cross, dot, gap, meet, minus, plus, times } from './vectors'

/** Ends this close to a wall are joined to it, as in the plan. */
const JOINED = 0.01
/** Walls that turn less than this go on in the same direction. */
const PARALLEL = 0.02

export interface WallSide extends Side {
  wall: Wall
}

export const sidesOfWall = (wall: Wall): WallSide[] => sidesOf(wall.path, false).map((side) => ({ ...side, wall }))

export const areParallel = (a: Point, b: Point) => Math.abs(cross(a, b)) < PARALLEL

/** The sides of other walls that end at a place, or pass there. */
export const touching = (sides: readonly WallSide[], at: Point, except: Id): WallSide[] =>
  sides.filter((side) => side.wall.id !== except && isBeside(at, side, 0) && isBeside(at, side, 1) && distance(at, side) <= JOINED)

/** Most walls are far away, and this is quicker to see than their distance. */
const isBeside = (at: Point, { from, to }: Side, axis: 0 | 1) => at[axis] >= Math.min(from[axis], to[axis]) - JOINED && at[axis] <= Math.max(from[axis], to[axis]) + JOINED

function distance(at: Point, { from, direction, length }: Side): number {
  const along = Math.min(length, Math.max(0, dot(minus(at, from), direction)))
  return gap(at, plus(from, times(direction, along)))
}

/**
 * Sides of walls that go aside, each one parallel to itself. Gives the walls that change: those that meet these sides follow along
 * their own line, and the ends of these sides slide along the walls that hold them. All of them belong to one storey.
 */
export function pushedWalls(walls: readonly Wall[], pushOf: (side: WallSide) => Point | undefined): Wall[] {
  const sides = walls.flatMap(sidesOfWall)
  const going = sides.filter(pushOf)
  const ends = ({ path: { points } }: Wall) => [points[0]!, points.at(-1)!]
  const changing = walls.filter((wall) => going.some((side) => side.wall === wall) || ends(wall).some((at) => touching(going, at, wall.id).length > 0))
  const lineOf = (side: WallSide): Point => plus(side.from, pushOf(side) ?? [0, 0])
  const crossing = (a: WallSide, b: WallSide) => meet(lineOf(a), a.direction, lineOf(b), b.direction)

  const endOf = (side: WallSide, at: Point, isStart: boolean): Point => {
    const others = touching(sides, at, side.wall.id)
    const across = others.filter((other) => !areParallel(other.direction, side.direction))
    const push = pushOf(side)
    if (push) {
      const [guide] = across.sort((a, b) => Math.abs(dot(a.direction, side.direction)) - Math.abs(dot(b.direction, side.direction)))
      return (guide && !pushOf(guide) && crossing(side, guide)) || plus(at, push)
    }
    const carrier = across.find(pushOf)
    if (!carrier) return at
    const next = crossing(side, carrier) ?? at
    // A wall that stays there, in line with the one that leaves, is not left alone.
    const isNeeded = others.some((other) => !pushOf(other) && areParallel(other.direction, carrier.direction))
    const isShorter = dot(minus(next, at), side.direction) < 0 !== isStart
    return isNeeded && isShorter ? at : next
  }

  return changing.flatMap((wall) => {
    const own = sidesOfWall(wall)
    const points = wall.path.points.map((at, i) => {
      const [before, after] = [own[i - 1], own[i]]
      const next = before && after ? cornerOf(at, before, after, (side) => pushOf(side as WallSide)) : endOf((before ?? after)!, at, !before)
      return gap(next, at) < 1e-9 ? at : cleaned(next)
    })
    return points.every((point, i) => point === wall.path.points[i]) ? [] : [{ ...wall, path: { ...wall.path, points } }]
  })
}

/** Whether a side of a path has lost its length, or runs the other way. */
export const isSpent = (before: Path, after: Path, closed: boolean): boolean => {
  const old = sidesOf(before, closed)
  return sidesOf(after, closed).some(({ direction, length }, i) => !(length > JOINED) || dot(direction, old[i]!.direction) <= 0)
}

/** The openings of a wall whose path has changed: they stay where they are in the building. Gives those whose distance to its start is another one. */
export function keptOpenings(project: Project, before: Wall, after: Wall, openings: readonly Opening[]): Opening[] {
  const [old, now] = [stretchesOf(before.path), stretchesOf(after.path)]
  return openings.flatMap((opening) => {
    const from = resolve(project, opening.position)
    if (from === undefined) return []
    const middle = from + (resolve(project, opening.width) ?? 0) / 2
    const i = Math.max(0, old.findLastIndex(({ start }) => start <= middle))
    const [was, is] = [old[i]!, now[i]!]
    const [ahead, behind] = [minus(is.from, was.from), minus(is.to, was.to)]
    // When the whole side goes, they go with it. Otherwise one of its ends slides along it, and they do not follow.
    const by = gap(ahead, behind) < 1e-6 ? is.start - was.start : is.start - was.start - dot(ahead, is.direction)
    return Math.abs(by) < 1e-6 ? [] : [{ ...opening, position: given(clean(from + by)) }]
  })
}

function stretchesOf(path: Path) {
  let start = 0
  return sidesOf(path, false).map((side, i) => {
    const stretch = { ...side, start }
    start += side.isCurved ? lengthOf({ points: [side.from, side.to], bulges: { 0: path.bulges?.[i] ?? 0 } }) : side.length
    return stretch
  })
}
