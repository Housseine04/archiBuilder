import { lazy, once } from '../core/memo'
import { segmentsOf } from '../core/path'
import type { Id, Path, Point, Project, Room } from '../core/types'
import { find, heightOf } from '../core/values'
import { pathLength, pointAt } from '../plan'
import { OVERHEAD } from '../plan/floors'
import { passingOn } from '../plan/passing'
import { boxesMeet, boxOf, contains, longestInside, type Polygon } from '../plan/polygon'
import { SKIN } from './display'
import { endIn } from './openings'
import { ribbon } from './ribbon'
import { roofsOver, type RoofOver } from './roofs'
import { platesOf, roomFaces, standingWalls, uprightsOf, type Plate, type StandingWall } from './storeys'

/** What surrounds a room, from which its linings are made. Plain data: the linings change only when it does. */
export interface Around {
  boundary: Polygon
  walls: Array<{ polygon: Polygon; low: number; high: number }>
  passages: Passage[]
  /** What one walks on, the highest first, and what is overhead, the lowest first. */
  floors: Plate[]
  covers: Plate[]
  /** The sloped roofs that go up past the floor of the room. */
  slopes: RoofOver[]
  /** The rooms of the storeys above. What is over them is their ceiling, and the walls around them are theirs. */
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
  /** The heights between which the wall is there, when it becomes thinner beside the opening. */
  beside: readonly [low: number, high: number]
  /** Its bottom is a sill that comes out into the room, which no finish of the walls covers. */
  isOnLedge: boolean
}

/** Just outside the face of a wall, and farther than the short segments that replace an arc stand off it. */
const BESIDE = 1e-3

/** Where everything stands in a building, worked out when it is asked for. */
export type Site = ReturnType<typeof siteOf>

export const siteOf = (project: Project) => ({
  /** The walls of a storey, and the closed rooms up to the faces that one sees. */
  walls: once((storey: Id) => standingWalls(project, storey)),
  faces: once((storey: Id) => roomFaces(project, storey)),
  plates: lazy(() => platesOf(project)),
  slopes: lazy(() => roofsOver(project)),
  uprights: lazy(() => uprightsOf(project)),
})

/** Null while the room is not closed, or while the level of its storey is unknown. */
export function aroundRoom(project: Project, room: Room, site: Site): Around | null {
  const levelOf = (storey: Id) => heightOf(project, { level: find(project.storeys, storey)!.level })
  const boundary = site.faces(room.storey).get(room.id)
  const level = levelOf(room.storey)
  if (!boundary || level === undefined) return null
  const box = boxOf(boundary.outer)
  const plates = site.plates().filter((plate) => boxesMeet(plate.box, box))
  const floors = plates.filter(({ low, high }) => !isOver(level, low) && Math.abs(high - level) < OVERHEAD).sort((a, b) => b.high - a.high)
  // A wall that comes from a lower storey is a wall of this room from its floor up.
  const foot = Math.min(level, ...floors.map(({ high }) => high))
  const passing = passingOn(project, room.storey).through.flatMap(({ id, storey }) => site.walls(storey).filter(({ wall, high }) => wall.id === id && high > foot))
  const walls = [...site.walls(room.storey), ...passing.map((wall) => ({ ...wall, low: Math.max(wall.low, foot) }))]
    .filter((wall) => boxesMeet(wall.box, box, SKIN))
  return {
    boundary,
    walls: walls.map(({ polygon, low, high }) => ({ polygon, low, high })),
    passages: walls.flatMap((wall) => passagesOf(project, wall, boundary)),
    floors,
    covers: plates.filter(({ low }) => isOver(level, low)).sort((a, b) => a.low - b.low),
    slopes: site.slopes().filter(({ box: own, highest }) => highest > level && boxesMeet(own, box)),
    above: Object.keys(project.storeys).flatMap((id) => {
      const higher = levelOf(id)
      return higher === undefined || higher <= level ? [] : [...site.faces(id).values()].filter(({ outer }) => boxesMeet(boxOf(outer), box)).map((polygon) => ({ polygon, level: higher }))
    }),
  }
}

/** Whether what begins at a height is over the heads in a room, rather than underfoot. */
export const isOver = (level: number, low: number) => low >= level + OVERHEAD

function passagesOf(project: Project, { wall, base, assembly, openings, offsets, ...part }: StandingWall, boundary: Polygon): Passage[] {
  const [left, right] = [offsets[0]!, offsets.at(-1)!]
  const layers = find(project.assemblies, assembly)!.layers
  return openings.flatMap(({ id, from, to, sill, head, lean }) => {
    const opening = find(project.elements, id)
    const [low, high] = [base + sill, base + head]
    const beside = [Math.max(low, part.low), Math.min(high, part.high)] as const
    if (opening?.type !== 'opening' || beside[1] <= beside[0]) return []
    const span: Span = [Math.max(0, from), Math.min(pathLength(wall.path), to)]
    const end = endIn(opening, wall, offsets, layers)
    const clear = ribbon(wall.path, span[0] + SKIN, span[1] - SKIN, left + 2 * SKIN, right - 2 * SKIN, lean)
    let isOnLedge = false
    const reveals = ([['left', left + BESIDE, left + SKIN, end], ['right', right - BESIDE, end, right - SKIN]] as const).flatMap(([side, offset, a, b]) => {
      const jambs: Span = [span[0] + lean[0] * offset, span[1] + lean[1] * offset]
      const seen = seenIn(boundary, wall.path, jambs, offset)
      if (!seen) return []
      if (opening.ledge?.side === side) isOnLedge = true
      // What is seen ends at a jamb, which may not be square to the wall, or in front of a partition.
      const [start, stop] = seen.map((at, i) => (at === jambs[i] ? { at: span[i]!, lean: lean[i]! } : { at, lean: 0 })) as [End, End]
      return ribbon(wall.path, start.at, stop.at, a, b, [start.lean, stop.lean]) ?? []
    })
    return clear && reveals.length > 0 ? [{ clear, reveals, low, high, beside, isOnLedge }] : []
  })
}

/** Two distances along a path. */
type Span = readonly [from: number, to: number]
interface End {
  at: number
  lean: number
}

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
