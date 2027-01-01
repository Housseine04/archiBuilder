import { placeOn } from '../core/ends'
import { sidesAcross } from '../core/sides'
import { tieProblem } from '../core/tie'
import type { Bound, Id, Opening, Point, Project, Tie, Wall } from '../core/types'
import { clean } from '../core/values'
import { dot, gap, minus, times } from '../core/vectors'
import { sidesOfWall } from '../core/walls-aside'
import { passingOn } from '../plan/passing'

/** Places this close to each other are one place, in metres. */
const SAME = 0.005
/** A wall that turns less than this from the line of a figure runs beside it. */
const BESIDE = 0.02
/** Of two things at one place, the one that a figure is written for: an opening, then a wall, then what else has a corner there. */
const RANK = { opening: 0, face: 1, path: 2, point: 3 }

/** Something that ends across the line of a figure. */
interface End {
  bound: Bound
  /** Along the line. */
  at: number
  /** Where it is beside the line, from one side of it to the other. */
  from: number
  to: number
  rank: number
  /** The axis of a wall, or its end inside another one: meant only by a figure that ends right there. */
  isInside: boolean
}

/**
 * What a figure of a plan runs between: the faces, the jambs or the corners that stand at its two ends, those nearest to it when there are
 * several. `near` is what may be missed at each end, in metres. Null when nothing stands there, or when two places may be meant.
 */
export function betweenOn(project: Project, storey: Id, [a, b]: readonly [Point, Point], near: number): Omit<Tie, 'seen'> | null {
  const length = gap(a, b)
  if (length < SAME) return null
  const axis = times(minus(b, a), 1 / length)
  const ends = endsAlong(project, storey, axis)
  const aside = (at: Point) => dot(at, [-axis[1], axis[0]])
  const [from, to] = [a, b].map((at) => nearestTo(ends, dot(at, axis), aside(at), near))
  if (!from || !to) return null
  const tie = { from, to, along: alongOf(axis) }
  return JSON.stringify(from) === JSON.stringify(to) || tieProblem(project, tie) ? null : tie
}

/** In degrees from +x, from 0 to 180: the same line has one direction, whichever way it is read. */
function alongOf([x, y]: Point): number {
  const degrees = clean(Math.round(((Math.atan2(y, x) * 180) / Math.PI) * 100) / 100)
  return degrees < 0 ? clean(degrees + 180) : degrees >= 180 ? 0 : degrees
}

function nearestTo(ends: readonly End[], at: number, aside: number, near: number): Bound | undefined {
  const there = ends.filter((end) => Math.abs(end.at - at) <= (end.isInside ? SAME : near + SAME))
  const first = there.sort((p, q) => Math.abs(p.at - at) - Math.abs(q.at - at))[0]
  if (!first) return undefined
  // Two places may be meant, unless the figure ends right on one of them.
  if (Math.abs(first.at - at) > SAME && there.some((end) => Math.abs(end.at - first.at) > SAME)) return undefined
  const farOf = ({ from, to }: End) => Math.max(0, from - aside, aside - to)
  return there.filter((end) => Math.abs(end.at - first.at) <= SAME).sort((p, q) => {
    const further = farOf(p) - farOf(q)
    return Math.abs(further) > SAME ? further : p.rank - q.rank
  })[0]!.bound
}

function endsAlong(project: Project, storey: Id, axis: Point): End[] {
  const across: Point = [-axis[1], axis[0]]
  const here = [...Object.values(project.elements).filter((element) => element.storey === storey), ...passingOn(project, storey).through]
  const walls = here.filter((element): element is Wall => element.type === 'wall')
  const held = new Set(walls.map(({ id }) => id))
  const found = (bound: Bound, rank: number, places: readonly Point[], isInside = false): End[] => {
    const at = placeOn(project, bound, axis)
    const beside = places.map((place) => dot(place, across))
    return at === undefined ? [] : [{ bound, at, rank, isInside, from: Math.min(...beside), to: Math.max(...beside) }]
  }
  return [
    ...walls.flatMap((wall): End[] => {
      const [side] = sidesAcross(sidesOfWall(wall), axis)
      if (!side) return []
      const faces = (['left', 'right'] as const).flatMap((face) => found({ kind: 'wall', wall: wall.id, face }, RANK.face, [side.from, side.to]))
      return [...faces, ...found({ kind: 'wall', wall: wall.id, face: 'path' }, RANK.path, [side.from, side.to], faces.length === 2)]
    }),
    ...Object.values(project.elements).filter((element): element is Opening => element.type === 'opening' && held.has(element.wall)).flatMap((opening) => {
      const wall = project.elements[opening.wall] as Wall
      const side = sidesOfWall(wall).find(({ direction }) => Math.abs(dot(direction, across)) < BESIDE)
      return side ? (['start', 'end'] as const).flatMap((edge) => found({ kind: 'opening', opening: opening.id, edge }, RANK.opening, [side.from])) : []
    }),
    ...here.flatMap((element) => (element.type === 'pillar' || element.type === 'lift'
      ? element.outline.points.flatMap((place, point) => found({ kind: 'point', element: element.id, point }, RANK.point, [place])) : [])),
    ...walls.flatMap((wall) => (['start', 'end'] as const).flatMap((end) =>
      found({ kind: 'wall', wall: wall.id, face: 'path', end }, RANK.point, [wall.path.points.at(end === 'start' ? 0 : -1)!], true))),
  ]
}
