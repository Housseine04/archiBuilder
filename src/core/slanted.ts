import { cornersOf } from './ends'
import type { Bound, Point, Project } from './types'
import { clean } from './values'
import { cross, gap, minus, ofAngle, times } from './vectors'

/** The least and the greatest length between two places. */
export interface Reach {
  least: number
  most: number
}

/** Places this close past the end of a wall are still in front of it. */
const PAST = 1e-6

/**
 * How long a figure can be between two places that no single length separates: walls that are not parallel, or that do not lie square to
 * the direction of the figure. It is measured square to each of them in turn, or in this direction. Undefined while a value is missing,
 * and when they do not face each other.
 */
export function reachBetween(project: Project, [from, to]: readonly [Bound, Bound], along?: number): Reach | undefined {
  const [a, b] = [cornersOf(project, from), cornersOf(project, to)]
  if (!a || !b) return undefined
  const found = piecesOf(a).flatMap((one) => piecesOf(b).flatMap((other) => {
    const ways = along !== undefined ? [ofAngle(along)] : [one, other].filter(isLong).map(normalOf)
    return ways.flatMap((way) => [...one.flatMap((spot) => awayFrom(spot, other, way) ?? []), ...other.flatMap((spot) => awayFrom(spot, one, way) ?? [])])
  }))
  return found.length > 0 ? { least: clean(Math.min(...found)), most: clean(Math.max(...found)) } : undefined
}

type Piece = readonly [Point, Point]

/** A single place is a piece without a length. */
const piecesOf = (corners: readonly Point[]): Piece[] => (corners.length === 1 ? [[corners[0]!, corners[0]!]] : corners.slice(1).map((to, i) => [corners[i]!, to]))

const isLong = ([from, to]: Piece) => gap(from, to) > PAST

const normalOf = ([from, to]: Piece): Point => {
  const [x, y] = times(minus(to, from), 1 / gap(from, to))
  return [-y, x]
}

/** How far a place is from a piece in a direction. Undefined when it is not in front of it. */
function awayFrom(spot: Point, piece: Piece, way: Point): number | undefined {
  if (!isLong(piece)) return undefined
  const [from, to] = piece
  const side = minus(to, from)
  const turn = cross(way, side)
  if (Math.abs(turn) < PAST) return undefined
  const ahead = minus(from, spot)
  const place = cross(ahead, way) / turn
  return place < -PAST || place > 1 + PAST ? undefined : Math.abs(cross(ahead, side) / turn)
}
