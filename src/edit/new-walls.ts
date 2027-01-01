import type { Id, Point, Wall } from '../core/types'
import { signedArea } from '../plan/polygon'
import { crossings, cutAt, headingsOf, middleOfArc, pathOf, type Stretch } from './arc'
import { areApart } from './heights'
import { JOINED, SHORTEST_WALL } from './limits'
import { cleaned, cross, dot, from as going, gap, minus, times, towards } from './plane'
import { endAt, reversed, turnedWall } from './openings'
import { isAgainst, placeAlong, type Scene, type WallPlace } from './scene'
import type { Choices } from './types'

/**
 * What a new wall leaves once the walls that are there are taken into account: it stops against each wall that it crosses
 * and goes on after it, and is not drawn a second time where one runs along it or has it in its thickness.
 */
export function piecesOf(scene: Scene, choice: NonNullable<Choices['wall']>, stretch: Stretch): Stretch[] {
  return stretch.bulge === 0 ? straightPieces(scene, choice, stretch) : curvedPieces(scene, choice, stretch)
}

function straightPieces({ project, walls }: Scene, choice: NonNullable<Choices['wall']>, { from, to }: Stretch): Stretch[] {
  const length = gap(from, to)
  const direction = towards(from, to)
  const cuts = [0, length]
  const covered: Array<[number, number]> = []
  const crossed: WallPlace[] = []
  for (const place of walls.values()) {
    const { wall, edges, points } = place
    if (areApart(project, wall, choice)) continue
    for (const edge of edges) {
      const [a, b] = [edge.from, edge.to].map((at) => ({ along: dot(minus(at, from), direction), aside: cross(direction, minus(at, from)) })) as [Place, Place]
      if (Math.abs(a.aside) <= JOINED && Math.abs(b.aside) <= JOINED) {
        const [start, end] = [Math.max(0, Math.min(a.along, b.along)), Math.min(length, Math.max(a.along, b.along))]
        if (end - start > JOINED) covered.push([start, end])
        continue
      }
      if (a.aside * b.aside > 0) continue
      const along = a.along + ((b.along - a.along) * a.aside) / (a.aside - b.aside)
      const at = going(from, direction, along)
      // A wall that only ends here stops against the new one.
      const isEnd = gap(at, points[0]!) <= JOINED || gap(at, points.at(-1)!) <= JOINED
      if (isEnd) continue
      crossed.push(place)
      // A wall that ends in the thickness of the one that it reaches keeps its length.
      const isReached = length - along < SHORTEST_WALL && isAgainst(place, edge, to)
      if (along > 0 && along < length && !isReached) cuts.push(along)
    }
  }
  for (const [start, end] of covered) cuts.push(start, end)
  cuts.sort((a, b) => a - b)
  const placeAt = (along: number): Point => (along <= 0 ? from : along >= length ? to : cleaned(going(from, direction, along)))
  return cuts.slice(1).flatMap((end, i): Stretch[] => {
    const start = cuts[i]!
    const isWithin = (one: WallPlace) => [start, (start + end) / 2, end].every((along) => one.edges.some((edge) => isAgainst(one, edge, placeAt(along))))
    const isThere = covered.some(([a, b]) => start >= a - JOINED && end <= b + JOINED) || crossed.some(isWithin)
    return end - start < SHORTEST_WALL || isThere ? [] : [{ from: placeAt(start), to: placeAt(end), bulge: 0 }]
  })
}

function curvedPieces({ project, walls }: Scene, choice: NonNullable<Choices['wall']>, stretch: Stretch): Stretch[] {
  const beside = [...walls.values()].filter(({ wall }) => !areApart(project, wall, choice))
  const halves = cutAt(stretch, [0, 0.5, 1])
  const places = [stretch.from, stretch.to, halves[0]!.to, ...halves.map(middleOfArc)]
  if (beside.some((place) => places.every((at) => placeAlong(place, at).gap <= JOINED))) return []
  const cuts = beside.flatMap(({ edges, points }) => edges.flatMap((edge) => crossings(stretch, edge.from, edge.to).filter((part) => {
    const at = cutAt(stretch, [0, part])[0]!.to
    return gap(at, points[0]!) > JOINED && gap(at, points.at(-1)!) > JOINED
  })))
  return cutAt(stretch, [0, ...cuts.sort((a, b) => a - b), 1]).filter(({ from, to }) => gap(from, to) >= SHORTEST_WALL)
}

/** The directions in which the walls that end at a point leave it. */
export const leaving = ({ walls }: Scene, at: Point, without: readonly Id[]): Point[] => [...walls.values()].flatMap(({ wall }): Point[] => {
  const end = without.includes(wall.id) ? null : endAt(wall, at)
  if (!end) return []
  const { points, bulges } = wall.path
  const i = end === 'start' ? 0 : points.length - 2
  const [start, finish] = headingsOf({ from: points[i]!, to: points[i + 1]!, bulge: bulges?.[i] ?? 0 })
  return [end === 'start' ? start : times(finish, -1)]
})

interface Place {
  along: number
  aside: number
}

/**
 * Whether the inside of the building is on the left of the walls that one draws. A closed line tells it by itself.
 * Before that, it goes on like the façade that it continues, then as the line turns.
 */
export function isInsideLeft({ walls }: Scene, points: readonly Point[], isClosed: boolean, own: ReadonlySet<Id>): boolean {
  if (!isClosed) {
    const facades = [...walls.values()].flatMap(({ wall }) => (wall.external && !own.has(wall.id) ? [wall] : []))
    for (const [at, sameWay] of [[points[0]!, 'end'], [points.at(-1)!, 'start']] as const) {
      const [side, ...others] = facades.flatMap((wall) => endAt(wall, at) ?? [])
      if (side && others.length === 0) return side === sameWay
    }
  }
  return signedArea(points) > -1e-9
}

/** The walls of a façade already drawn that have to be turned round, now that the inside is known to be on the other side. */
export function turnedRound({ project, walls, openings }: Scene, drawn: ReadonlyArray<{ ids: readonly Id[]; from: Point; to: Point }>, insideLeft: boolean) {
  return drawn.flatMap(({ ids, from, to }) => ids.flatMap((id) => {
    const place = walls.get(id)
    if (!place?.wall.external) return []
    const isForwards = dot(towards(place.points[0]!, place.points.at(-1)!), towards(from, to)) > 0
    return isForwards === insideLeft ? [] : reversed(project, place.wall, openings.get(id) ?? [])
  }))
}

/**
 * A wall along a stretch, like another one that is travelled the same way, or as it was chosen. A façade runs with the inside
 * on its left. Its line keeps the side of the wall on which it was drawn.
 */
export function wallFrom(like: Omit<Wall, 'id' | 'path'>, id: Id, stretch: Stretch, insideLeft: boolean): Wall {
  const wall: Wall = { ...like, id, path: pathOf(stretch) }
  return like.external && !insideLeft ? turnedWall(wall) : wall
}
