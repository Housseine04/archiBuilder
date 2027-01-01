import type { Id, Point, Wall } from '../core/types'
import { signedArea } from '../plan/polygon'
import { areApart } from './heights'
import { JOINED, SHORTEST_WALL } from './limits'
import { cleaned, cross, dot, from as going, gap, minus, towards } from './plane'
import { endAt, reversed } from './openings'
import type { Scene } from './scene'
import type { Choices } from './types'

type Piece = [from: Point, to: Point]

/**
 * What a new wall leaves once the walls that are there are taken into account: it stops against each wall that it crosses
 * and goes on after it, and is not drawn a second time where one runs along it.
 */
export function piecesOf({ project, walls }: Scene, choice: NonNullable<Choices['wall']>, from: Point, to: Point): Piece[] {
  const length = gap(from, to)
  const direction = towards(from, to)
  const cuts = [0, length]
  const covered: Array<[number, number]> = []
  for (const { wall, edges, points } of walls.values()) {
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
      if (!isEnd && along > 0 && along < length) cuts.push(along)
    }
  }
  for (const [start, end] of covered) cuts.push(start, end)
  cuts.sort((a, b) => a - b)
  const place = (along: number): Point => (along <= 0 ? from : along >= length ? to : cleaned(going(from, direction, along)))
  return cuts.slice(1).flatMap((end, i): Piece[] => {
    const start = cuts[i]!
    const isThere = covered.some(([a, b]) => start >= a - JOINED && end <= b + JOINED)
    return end - start < SHORTEST_WALL || isThere ? [] : [[place(start), place(end)]]
  })
}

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

export function wallFrom(choice: NonNullable<Choices['wall']>, id: Id, storey: Id, [from, to]: Piece, insideLeft: boolean): Wall {
  const isTurned = choice.external && !insideLeft
  return { id, type: 'wall', storey, ...choice, path: { points: isTurned ? [to, from] : [from, to] } }
}
