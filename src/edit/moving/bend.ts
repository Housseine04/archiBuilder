import type { Element, Limit, Opening, Path, Point, Railing, Wall } from '../../core/types'
import { arcEntries, besideOf, middleOfArc, onLine, typed, type Stretch } from '../arc'
import { JOINED, MARK } from '../limits'
import { openingProblem } from '../openings'
import { cleaned, from as going, gap, leftOf, towards } from '../plane'
import { placeOf, sidesOfWall, type Scene } from '../scene'
import type { Entry } from '../types'
import { withPoint } from './rings'
import { wallProblem, withOpenings } from './walls'

/** What can be bent once it is drawn: it follows a line. */
export type Bendable = Wall | Railing | Limit

export const isBendable = (element: Element): element is Bendable => element.type === 'wall' || element.type === 'railing' || element.type === 'limit'

export const stretchOf = ({ points, bulges }: Path, index: number): Stretch => ({ from: points[index]!, to: points[index + 1]!, bulge: bulges?.[index] ?? 0 })

/**
 * Where the hand takes a side to bend it: at its middle. The middle of a wall moves it aside, and its length is written
 * above it or to its left: the hand takes the wall beside its other face.
 */
export function bendHandle(scene: Scene, element: Bendable, index: number): Point {
  const stretch = stretchOf(element.path, index)
  const [middle, place] = [middleOfArc(stretch), scene.walls.get(element.id)]
  if (!place) return middle
  const [x, y] = towards(stretch.from, stretch.to)
  const isLeft = x < -0.05 || (Math.abs(x) <= 0.05 && y < 0)
  return going(middle, leftOf([x, y]), isLeft ? place.left + MARK.handle : place.right - MARK.handle)
}

function withBulge({ bulges, ...path }: Path, index: number, bulge: number): Path {
  const { [index]: _, ...others } = bulges ?? {}
  const kept = bulge === 0 ? others : { ...others, [index]: bulge }
  return Object.keys(kept).length > 0 ? { ...path, bulges: kept } : path
}

/**
 * An element with one of its sides bent, and what goes with it. The openings of a wall keep their part of its length, and
 * the walls that stop against that side follow it along their own line.
 */
export function bent(scene: Scene, element: Bendable, index: number, bulge: number): { elements: Element[]; problem: string | null } {
  const next = { ...element, path: withBulge(element.path, index, bulge) }
  const home = scene.walls.get(element.id)
  if (next.type !== 'wall' || !home) return { elements: [next], problem: null }
  const [old, now] = [stretchOf(home.wall.path, index), stretchOf(next.path, index)]
  const followers = new Map<string, Wall>()
  for (const { wall } of scene.walls.values()) {
    if (wall.id === next.id) continue
    for (const k of [0, wall.path.points.length - 1]) {
      const [end, side] = [wall.path.points[k]!, k === 0 ? 0 : k - 1]
      const { aside, part } = besideOf(old, end)
      const isAgainst = part > 0 && part < 1 && aside <= home.left + JOINED && aside >= home.right - JOINED && Math.min(gap(end, old.from), gap(end, old.to)) > JOINED
      const to = isAgainst && !wall.path.bulges?.[side] ? onLine(now, aside, end, sidesOfWall(wall)[side]!.direction) : null
      if (to && gap(to, end) > 1e-9) followers.set(wall.id, { ...wall, path: withPoint((followers.get(wall.id) ?? wall).path, k, cleaned(to)) })
    }
  }
  const walls = [next, ...followers.values()]
  const elements = withOpenings(scene, walls)
  const openings = (scene.openings.get(next.id) ?? []).map((opening) => (elements.find(({ id }) => id === opening.id) ?? opening) as Opening)
  const [after, place] = [{ ...scene, openings: new Map([[next.id, openings]]) }, placeOf(scene.project, next)]
  return { elements, problem: wallProblem(scene, walls, true) ?? openings.map((opening) => openingProblem(after, place, opening)).find((problem) => problem !== null) ?? null }
}

/** The radius of each side that is bent. */
export function radiusEntries(path: Path): Entry[] {
  const sides = path.points.slice(1).flatMap((_, i) => (path.bulges?.[i] ? [i] : []))
  return sides.map((i) => ({ ...arcEntries(stretchOf(path, i), false)[0]!, field: i === 0 ? 'radius' : `radius-${i}`, ...(path.points.length > 2 && { label: `Rayon du côté ${i + 1}` }) }))
}

/** The same element with a typed radius for one of its sides, and what goes with it, or the reason why it cannot be. */
export function typedRadius(scene: Scene, element: Bendable, index: number, value: number): Element[] | string {
  const next = typed(stretchOf(element.path, index), 'radius', value)
  if ('problem' in next) return next.problem
  const { elements, problem } = bent(scene, element, index, next.bulge)
  return problem ?? elements
}
