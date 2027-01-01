import type { Id, Project, Wall } from '../core/types'
import { heightOf } from '../core/values'
import { area, pathLength, pointAt, type Polygon, type WallShape } from '../plan'
import { union } from '../plan/arrangement'
import { passingOn } from '../plan/passing'
import { contains } from '../plan/polygon'
import { elementsOf } from '../plan/walls'
import { placedWalls } from '../shapes/storeys'
import type { FloorOf, Subject } from './subject'

/** What a storey covers, walls included. Terraces and loggias are outside. */
export interface Footprint {
  floor: FloorOf
  polygons: Polygon[]
}

/** A wall where the plan of a storey cuts it: it can come from a storey below. */
export interface WallHere {
  wall: Wall
  /** Of its lower or upper part, whichever is there. */
  outline: Polygon
  /** Those of this storey. */
  openings: Extract<WallShape, { ok: true }>['openings']
  /** It closes nothing, such as a wall around a terrace. */
  isLow: boolean
}

/** A height at which plans are cut, while the project gives none, in metres. Only for drawing. */
const CUT = 1.2
/** An opening that only reaches this far into a storey belongs to the next one, in metres. */
const EDGE = 0.1
/** Smaller than this it is the gap of a drawing, not a part of a building. In square metres. */
const LEAST = 0.05
/** Where one looks at what is beside a wall: along it, and how far from its faces in metres. */
const BESIDE = { along: [0.1, 0.5, 0.9], away: 0.05 }

export function wallsHere(project: Project, floor: FloorOf): WallHere[] {
  const { storey, level, ceiling } = floor
  const through = passingOn(project, storey.id).through.filter((element) => element.type === 'wall')
  const placed = [...placedWalls(project, storey.id), ...through.flatMap(({ id, storey: own }) => {
    const wall = placedWalls(project, own).get(id)
    return wall ? [[id, wall] as const] : []
  })]
  return placed.flatMap(([id, { shape, offsets }]): WallHere[] => {
    const wall = project.elements[id]
    if (!shape.ok || wall?.type !== 'wall') return []
    const base = heightOf(project, wall.base)
    const { upper, openings } = shape
    const isUpper = upper?.from !== undefined && base !== undefined && base + upper.from <= cutOf(project, floor)
    return [{
      wall, outline: isUpper ? upper.outline : shape.outline, isLow: isLow(project, floor, wall, offsets),
      openings: base === undefined ? openings : openings.filter(({ sill, head }) => base + head > level + EDGE && base + sill < (ceiling ?? Infinity) - EDGE),
    }]
  })
}

/** A wall whose height is not known is not low, nor is one that closes a room: the slope of a roof can come down on it. */
function isLow(project: Project, floor: FloorOf, { path, top }: Wall, offsets: readonly number[]): boolean {
  if ((heightOf(project, top) ?? Infinity) > cutOf(project, floor)) return false
  const isInRoom = (aside: number) => BESIDE.along.some((t) => {
    const { at: [x, y], direction: [dx, dy] } = pointAt(path, pathLength(path) * t)
    return [...floor.rooms].some(([room, boundary]) => isIndoors(project, room) && contains(boundary, [x - dy * aside, y + dx * aside]))
  })
  return isInRoom(offsets[0]! + BESIDE.away) === isInRoom(offsets.at(-1)! - BESIDE.away)
}

/** The height at which the plan of a storey is cut. */
const cutOf = (project: Project, { level }: FloorOf) => level + (project.settings.planCut ?? CUT)

const isIndoors = (project: Project, id: Id) => {
  const room = project.elements[id]
  return room?.type === 'room' && room.use !== 'terrace'
}

/** What each storey covers on the plan, and all of them together. */
export function footprintsOf({ project, storeys }: Subject): { storeys: Footprint[]; whole: Polygon[] } {
  const own = storeys.flatMap((floor): Footprint[] => {
    const walls = wallsHere(project, floor).flatMap(({ outline, isLow }) => (isLow ? [] : [outline]))
    if (walls.length === 0) return []
    const terraces = elementsOf(project, floor.storey.id, 'room').filter(({ use }) => use === 'terrace')
    const isOutside = (hole: Polygon['outer']) => terraces.some(({ at }) => contains({ outer: hole, holes: [] }, at))
    const polygons = union(walls).map(({ outer, holes }) => ({ outer, holes: holes.filter(isOutside) }))
    // The walls of one part of a split level close nothing by themselves.
    const open = elementsOf(project, floor.storey.id, 'room').filter(({ use, at }) => use !== 'terrace' && !polygons.some((polygon) => contains(polygon, at))).flatMap(({ id }) => floor.rooms.get(id) ?? [])
    return [{ floor, polygons: union([...polygons, ...open]).filter((polygon) => area(polygon) > LEAST) }]
  })
  return { storeys: own, whole: union(own.flatMap(({ polygons }) => polygons)) }
}
