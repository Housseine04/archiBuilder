import { lazy, once } from '../core/memo'
import { segmentsOf } from '../core/path'
import type { Id, Path, Point, Project, Room } from '../core/types'
import { find, heightOf } from '../core/values'
import { pathLength, pointAt } from '../plan'
import { boxesMeet, boxOf, contains, longestInside, type Polygon } from '../plan/polygon'
import { SKIN } from './display'
import { endIn } from './openings'
import { ribbon } from './ribbon'
import { platesOf, roomFaces, standingWalls, type Plate, type StandingWall } from './storeys'

/** What surrounds a room, from which its linings are made. Plain data: the linings change only when it does. */
export interface Around {
  boundary: Polygon
  walls: Array<{ polygon: Polygon; low: number; high: number }>
  passages: Passage[]
  /** What one walks on, the highest first, and what is overhead, the lowest first. */
  floors: Plate[]
  covers: Plate[]
  /** The rooms of the storeys above. What is over them is their ceiling. */
  above: Array<{ polygon: Polygon; level: number }>
}

/** An opening in a wall of the room. */
export interface Passage {
  /** From one side of the wall to the other, as wide as what stays free between the linings of its jambs. */
  clear: Polygon
  /** From the face of the wall to the place in its thickness where the surfaces of the room end, on each side where the room sees it. */
  reveals: Polygon[]
  low: number
  high: number
}

/** In metres above the level of a room: what is higher is over the heads, the rest is underfoot. */
const OVERHEAD = 1.5
/** Just outside the face of a wall, and farther than the short segments that replace an arc stand off it. */
const BESIDE = 1e-3

/** Where everything stands in a building, worked out when it is asked for. */
export type Site = ReturnType<typeof siteOf>

export const siteOf = (project: Project) => ({
  /** The walls of a storey, and the closed rooms up to the faces that one sees. */
  walls: once((storey: Id) => standingWalls(project, storey)),
  faces: once((storey: Id) => roomFaces(project, storey)),
  plates: lazy(() => platesOf(project)),
})

/** Null while the room is not closed, or while the level of its storey is unknown. */
export function aroundRoom(project: Project, room: Room, site: Site): Around | null {
  const levelOf = (storey: Id) => heightOf(project, { level: find(project.storeys, storey)!.level })
  const boundary = site.faces(room.storey).get(room.id)
  const level = levelOf(room.storey)
  if (!boundary || level === undefined) return null
  const box = boxOf(boundary.outer)
  const walls = site.walls(room.storey).filter((wall) => boxesMeet(wall.box, box, SKIN))
  const plates = site.plates().filter((plate) => boxesMeet(plate.box, box))
  return {
    boundary,
    walls: walls.map(({ polygon, low, high }) => ({ polygon, low, high })),
    passages: walls.flatMap((wall) => passagesOf(project, wall, boundary)),
    floors: plates.filter(({ low, high }) => !isOver(level, low) && Math.abs(high - level) < OVERHEAD).sort((a, b) => b.high - a.high),
    covers: plates.filter(({ low }) => isOver(level, low)).sort((a, b) => a.low - b.low),
    above: Object.keys(project.storeys).flatMap((id) => {
      const higher = levelOf(id)
      return higher === undefined || higher <= level ? [] : [...site.faces(id).values()].filter(({ outer }) => boxesMeet(boxOf(outer), box)).map((polygon) => ({ polygon, level: higher }))
    }),
  }
}

/** Whether what begins at a height is over the heads in a room, rather than underfoot. */
export const isOver = (level: number, low: number) => low >= level + OVERHEAD

function passagesOf(project: Project, { wall, shape, offsets, low }: StandingWall, boundary: Polygon): Passage[] {
  const [left, right] = [offsets[0]!, offsets.at(-1)!]
  const layers = find(project.assemblies, wall.assembly)!.layers
  return shape.openings.flatMap(({ id, from, to, sill, head }) => {
    const opening = find(project.elements, id)
    if (opening?.type !== 'opening') return []
    const span: Span = [Math.max(0, from), Math.min(pathLength(wall.path), to)]
    const end = endIn(opening, wall, offsets, layers)
    const clear = ribbon(wall.path, span[0] + SKIN, span[1] - SKIN, left + 2 * SKIN, right - 2 * SKIN)
    const reveals = ([[left + BESIDE, left + SKIN, end], [right - BESIDE, end, right - SKIN]] as const).flatMap(([beside, a, b]) => {
      const seen = seenIn(boundary, wall.path, span, beside)
      return (seen && ribbon(wall.path, seen[0], seen[1], a, b)) ?? []
    })
    return clear && reveals.length > 0 ? [{ clear, reveals, low: low + sill, high: low + head }] : []
  })
}

/** Two distances along a path. */
type Span = readonly [from: number, to: number]

/** The part of an opening that is beside the room, at an offset from the path. A partition may end against a window. */
function seenIn(boundary: Polygon, path: Path, [from, to]: Span, offset: number): Span | null {
  const seen: number[] = []
  let start = 0
  for (const { length, arc } of segmentsOf(path, false)) {
    const [first, last] = [Math.max(from - start, 0), Math.min(to - start, length)]
    if (last - first > SKIN) {
      const { at: [x, y], direction: [dx, dy] } = pointAt(path, start + (first + last) / 2)
      const middle: Point = [x - dy * offset, y + dx * offset]
      const half = (last - first) / 2
      const inside = arc ? contains(boundary, middle) && [-half, half] : longestInside(boundary, middle, [dx, dy], -half, half)
      if (inside) seen.push(...inside.map((distance) => start + first + half + distance))
    }
    start += length
  }
  if (seen.length === 0) return null
  const near = (distance: number, jamb: number) => (Math.abs(distance - jamb) < SKIN ? jamb : distance)
  return [near(Math.min(...seen), from), near(Math.max(...seen), to)]
}
