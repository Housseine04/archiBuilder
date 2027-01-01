import type { Element, Id, Point, Wall } from '../../core/types'
import { JOINED, SHORTEST_WALL } from '../limits'
import { keptOpenings } from '../openings'
import { cleaned, cross, dot, from as going, gap, leftOf, meet, minus, nearest, nearestOn, plus, towards } from '../plane'
import { isAgainst, isNear, sidesOfWall, type Scene, type Side } from '../scene'

const TOO_SHORT = `Un mur fait au moins ${SHORTEST_WALL * 100} cm.`

const isParallel = (a: Side, b: Side) => Math.abs(cross(a.direction, b.direction)) < 0.02
const keyOf = ({ wall, index }: Side) => `${wall.id}/${index}`

/** The sides of other walls that a point of a wall touches: those that end there, and those that pass there. */
function touching({ walls }: Scene, at: Point, except: Id): Side[] {
  return [...walls.values()].flatMap((place) => {
    const isBeside = place.wall.id !== except && place.edges.some(({ box }) => isNear(box, at, JOINED + Math.max(place.left, -place.right)))
    return isBeside ? sidesOfWall(place.wall).filter((side) => isAgainst(place, side, at)) : []
  })
}

/** Whether a wall meets another one that is not among these. */
export const isHeld = (scene: Scene, walls: readonly Wall[]): boolean => {
  const own = new Set(walls.map(({ id }) => id))
  const isOther = ({ wall }: Side) => !own.has(wall.id)
  if (walls.some(({ id, path: { points } }) => [points[0]!, points.at(-1)!].some((at) => touching(scene, at, id).some(isOther)))) return true
  return [...scene.walls.values()].some(({ wall, points }) => !own.has(wall.id) && [points[0]!, points.at(-1)!].some((at) => touching(scene, at, wall.id).some((side) => !isOther(side))))
}

/**
 * Sides of walls that go aside together, each one parallel to itself. Gives the walls that change for a movement: the walls
 * that meet these sides follow along their own line, and the ends of these sides slide along the walls that hold them.
 */
export function pullSides(scene: Scene, sides: readonly Side[]): (by: Point) => Wall[] {
  const pulled = new Set(sides.map(keyOf))
  const isPulled = (side: Side) => pulled.has(keyOf(side))
  const own = new Set(sides.map(({ wall }) => wall.id))
  type Corner = (by: Point) => Point
  const corners: Array<{ wall: Wall; places: Map<number, Corner> }> = []
  const lineOf = (side: Side, by: Point) => (isPulled(side) ? plus(side.from, by) : side.from)
  const meeting = (a: Side, b: Side, by: Point) => meet(lineOf(a, by), a.direction, lineOf(b, by), b.direction)

  for (const { wall } of scene.walls.values()) {
    const places = new Map<number, Corner>()
    const mine = own.has(wall.id) ? sidesOfWall(wall) : []
    mine.slice(1).forEach((after, i) => {
      const before = mine[i]!
      if (isPulled(before) || isPulled(after)) places.set(i + 1, (by) => meeting(before, after, by) ?? plus(after.from, by))
    })
    const { points } = wall.path
    for (const k of [0, points.length - 1]) {
      const at = points[k]!
      const side = mine[k === 0 ? 0 : k - 1]
      if (side && isPulled(side)) places.set(k, pulledEnd(side, at))
      else if (sides.some((one) => isAgainst(scene.walls.get(one.wall.id)!, one, at))) {
        const followed = follower(sidesOfWall(wall)[k === 0 ? 0 : k - 1]!, at, k === 0)
        if (followed) places.set(k, followed)
      }
    }
    if (places.size > 0) corners.push({ wall, places })
  }

  function pulledEnd(side: Side, at: Point): Corner {
    const guides = touching(scene, at, side.wall.id).filter((other) => !isParallel(other, side))
    if (guides.length === 0 || guides.some(isPulled)) return (by) => plus(at, by)
    const guide = guides.sort((a, b) => Math.abs(cross(b.direction, side.direction)) - Math.abs(cross(a.direction, side.direction)))[0]!
    return (by) => meet(plus(side.from, by), side.direction, at, guide.direction) ?? plus(at, by)
  }

  function follower(side: Side, at: Point, isStart: boolean): Corner | null {
    const others = touching(scene, at, side.wall.id)
    const carrier = others.find((other) => isPulled(other) && !isParallel(other, side))
    if (!carrier) return null
    // A wall that stays there, in line with the one that leaves, is not left alone.
    const isNeeded = others.some((other) => !isPulled(other) && isParallel(other, carrier))
    return (by) => {
      // It stays at the same place in the thickness of the wall that carries it: on its line or at a face.
      const next = meet(side.from, side.direction, plus(at, by), carrier.direction) ?? at
      const isShorter = dot(minus(next, at), side.direction) < 0 !== isStart
      return isNeeded && isShorter ? at : next
    }
  }

  return (by) => corners.flatMap(({ wall, places }) => {
    const changed = [...places].map(([k, place]) => [k, cleaned(place(by))] as const).filter(([k, at]) => gap(at, wall.path.points[k]!) > 1e-9)
    return changed.length > 0 ? [withCorners(wall, new Map(changed))] : []
  })
}

const withCorners = (wall: Wall, corners: ReadonlyMap<number, Point>): Wall =>
  ({ ...wall, path: { ...wall.path, points: wall.path.points.map((at, i) => corners.get(i) ?? at) } })

/** The corners of the walls at a place. */
export const wallsAt = ({ walls }: Scene, at: Point): Array<{ wall: Wall; indexes: number[] }> =>
  [...walls.values()].flatMap(({ wall }) => {
    const indexes = wall.path.points.flatMap((point, i) => (gap(point, at) <= JOINED ? [i] : []))
    return indexes.length > 0 ? [{ wall, indexes }] : []
  })

/** All the ends that meet at a place go to another one. The walls that stop against a side that turns follow along their own line. */
export function pullCorner(scene: Scene, at: Point): (to: Point) => Wall[] {
  const here = wallsAt(scene, at)
  const own = new Set(here.map(({ wall }) => wall.id))
  const turning = here.flatMap(({ wall }) => sidesOfWall(wall).filter(({ from, to }) => gap(from, at) <= JOINED || gap(to, at) <= JOINED))
  const stopped = [...scene.walls.values()].flatMap(({ wall }) => {
    if (own.has(wall.id)) return []
    const sides = sidesOfWall(wall)
    return ([0, wall.path.points.length - 1] as const).flatMap((k) => {
      const [side, end] = [sides[k === 0 ? 0 : k - 1]!, wall.path.points[k]!]
      const carrier = turning.find((one) => isAgainst(scene.walls.get(one.wall.id)!, one, end) && Math.min(gap(end, one.from), gap(end, one.to)) > JOINED)
      return carrier && !isParallel(carrier, side) ? [{ wall, k, side, carrier, aside: cross(carrier.direction, minus(end, carrier.from)) }] : []
    })
  })
  return (to) => {
    const place = cleaned(to)
    const moved = (point: Point) => (gap(point, at) <= JOINED ? place : point)
    const walls = new Map(here.map(({ wall, indexes }) => [wall.id, withCorners(wall, new Map(indexes.map((i) => [i, place])))]))
    for (const { wall, k, side, carrier, aside } of stopped) {
      const [a, b] = [moved(carrier.from), moved(carrier.to)]
      if (gap(a, b) === 0) continue
      const direction = towards(a, b)
      const next = meet(side.from, side.direction, going(a, leftOf(direction), aside), direction)
      if (next) walls.set(wall.id, withCorners(walls.get(wall.id) ?? wall, new Map([[k, cleaned(next)]])))
    }
    return [...walls.values()]
  }
}

/** Whether an end of a side stands against a wall that goes on past it, and makes no corner there. */
export function stopsAt(scene: Scene, side: Side, end: 'start' | 'end'): boolean {
  const at = end === 'start' ? side.from : side.to
  const isCorner = wallsAt(scene, at).some(({ wall, indexes }) => wall.id !== side.wall.id || indexes.some((i) => i > 0 && i < wall.path.points.length - 1))
  return !isCorner && touching(scene, at, side.wall.id).some((other) => !isParallel(other, side))
}

/** One side of a wall gets another length. One of its ends stays, and the walls that form a corner with the other one move parallel to themselves. */
export function stretch(scene: Scene, { wall, index, direction, ...ends }: Side, length: number, stays: 'start' | 'end' = 'start'): Wall[] {
  const [from, to] = stays === 'start' ? [ends.from, ends.to] : [ends.to, ends.from]
  const goal = going(from, direction, stays === 'start' ? length : -length)
  const neighbours = wallsAt(scene, to).flatMap(({ wall: other, indexes }) =>
    sidesOfWall(other).filter((side) => indexes.some((i) => side.index === i || side.index === i - 1) && !(other.id === wall.id && side.index === index)))
  const square = neighbours.filter((side) => Math.abs(cross(side.direction, direction)) >= 0.02)
  return square.length > 0 ? pullSides(scene, square)(minus(goal, to)) : pullCorner(scene, to)(goal)
}

/** Why walls cannot become like this. `areParallel` when none of them may turn. */
export function wallProblem(scene: Scene, walls: readonly Wall[], areParallel: boolean): string | null {
  const isWrong = walls.some((wall) => {
    const before = sidesOfWall(scene.walls.get(wall.id)!.wall)
    return sidesOfWall(wall).some(({ from, to, direction }, i) => {
      const old = before[i]!
      const isSame = gap(from, old.from) < 1e-9 && gap(to, old.to) < 1e-9
      return !isSame && (gap(from, to) < SHORTEST_WALL || (areParallel && dot(direction, old.direction) < 0))
    })
  })
  return isWrong ? TOO_SHORT : null
}

/** Walls with those of their openings that change with them. */
export const withOpenings = (scene: Scene, walls: readonly Wall[]): Element[] => walls.flatMap((wall) => [wall, ...keptOpenings(scene, wall)])

/** The side of a wall that is nearest to a point. */
export const sideNear = (wall: Wall, at: Point): Side => nearest(sidesOfWall(wall), Infinity, ({ from, to }) => nearestOn(at, from, to).gap)!
