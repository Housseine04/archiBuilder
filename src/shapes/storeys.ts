import { memo } from '../core/memo'
import type { Element, Id, Point, Project, Roof, Slab, Wall } from '../core/types'
import { heightOf } from '../core/values'
import { assemblyThickness, flatten, pointAt, pathLength, type WallShape } from '../plan'
import { arrange, edgesOf, type Line } from '../plan/arrangement'
import { outlineOf } from '../plan/body'
import { shapesOf } from '../plan/joints'
import { boxOf, contains, type Box, type Polygon } from '../plan/polygon'
import { polygonOf, roomShapes } from '../plan/rooms'
import { elementsOf, storeyWalls, wallShapes, type StoreyWalls } from '../plan/walls'

/** Which faces of a wall are outdoors. */
export interface Sides {
  left: boolean
  right: boolean
}

export interface PlacedWall {
  shape: WallShape
  /** The faces and the limits between the layers, from left to right: distances to the left of the path. Empty while the wall cannot be shaped. */
  offsets: readonly number[]
}

/** The place that a wall, a slab or a flat roof takes, when everything about it is known. */
export interface Standing {
  polygon: Polygon
  box: Box
  low: number
  high: number
}

export interface StandingWall extends Standing {
  wall: Wall
  shape: Extract<WallShape, { ok: true }>
  offsets: readonly number[]
}

export interface Plate extends Standing {
  storey: Id
  isRoof: boolean
}

/** How far from its face, and where along it, one looks at what is beside a wall. */
const BESIDE = 0.02
const SAMPLES = [0.1, 0.3, 0.5, 0.7, 0.9]

interface Joined {
  walls: StoreyWalls
  outlines: Polygon[]
  outdoors: Map<Id, Sides>
}

// The openings change nothing here, so a moved window does not join the walls of its storey again.
const keptJoined = memo<Wall, Joined>()
const keptPlaced = memo<Wall, Map<Id, PlacedWall>>()
const keptFaces = memo<Element, Map<Id, Polygon>>()

function joinedWalls(project: Project, storey: Id): Joined {
  const all = elementsOf(project, storey, 'wall')
  const terraces = elementsOf(project, storey, 'room').filter(({ use }) => use === 'terrace')
  const make = () => {
    const walls = storeyWalls(project, storey)
    const outlines = shapesOf(walls.bodies, walls.joints).map(outlineOf)
    return { walls, outlines, outdoors: outdoorsOf(walls, outlines, terraces.map(({ at }) => at)) }
  }
  return all[0] ? keptJoined(all[0], [project.assemblies, project.globals, project.levels, ...all, ...terraces], make) : make()
}

/** The walls of a storey, joined and cut by their openings. */
export function placedWalls(project: Project, storey: Id): Map<Id, PlacedWall> {
  const joined = joinedWalls(project, storey)
  const make = () => {
    const offsets = new Map(joined.walls.bodies.map((body) => [body.id, body.offsets]))
    return new Map([...wallShapes(project, joined.walls)].map(([id, shape]) => [id, { shape, offsets: offsets.get(id) ?? [] }]))
  }
  const [first] = elementsOf(project, storey, 'wall')
  return first ? keptPlaced(first, [joined, project.globals, ...elementsOf(project, storey, 'opening')], make) : make()
}

/** The walls of a storey that have a volume. */
export function standingWalls(project: Project, storey: Id): StandingWall[] {
  const placed = placedWalls(project, storey)
  return elementsOf(project, storey, 'wall').flatMap((wall) => {
    const { shape, offsets } = placed.get(wall.id)!
    const [low, high] = [heightOf(project, wall.base), heightOf(project, wall.top)]
    if (!shape.ok || low === undefined || high === undefined || high - low < 1e-6) return []
    return [{ wall, shape, offsets, polygon: shape.outline, box: boxOf(shape.outline.outer), low, high }]
  })
}

/** The slabs and the flat roofs of the whole building that have a volume. */
export function platesOf(project: Project): Plate[] {
  const isPlate = (element: Element): element is Slab | Roof =>
    element.type === 'slab' || (element.type === 'roof' && Object.keys(element.slopes).length === 0)
  return Object.values(project.elements).filter(isPlate).flatMap((element) => {
    const [high, thickness] = [heightOf(project, element.top), assemblyThickness(project, element.assembly)]
    const polygon = polygonOf(element.outline, element.holes)
    if (high === undefined || thickness === undefined || !polygon) return []
    return [{ polygon, box: boxOf(polygon.outer), low: high - thickness, high, storey: element.storey, isRoof: element.type === 'roof' }]
  })
}

/** The closed rooms of a storey, up to the faces that one sees, however their areas are measured. */
export function roomFaces(project: Project, storey: Id): Map<Id, Polygon> {
  const { assemblies, globals, levels, settings } = project
  const around = (['room', 'wall', 'pillar', 'railing', 'slab'] as const).flatMap((type): Element[] => elementsOf(project, storey, type))
  if (around[0]?.type !== 'room') return new Map()
  return keptFaces(around[0], [assemblies, globals, levels, ...around], () => {
    const { walls, outlines } = joinedWalls(project, storey)
    const rooms = roomShapes({ ...project, settings: { ...settings, areaRule: 'finished-faces' } }, storey, walls, outlines)
    return new Map(rooms.flatMap(({ id, boundary }) => (boundary ? [[id, boundary]] : [])))
  })
}

/**
 * For each external wall that can be shaped, the faces that are outdoors: those that look at a place that the walls
 * do not close, or that holds a terrace.
 */
export const outdoorSides = (project: Project, storey: Id): Map<Id, Sides> => joinedWalls(project, storey).outdoors

function outdoorsOf(storey: StoreyWalls, outlines: Polygon[], terraces: Point[]): Map<Id, Sides> {
  const external = storey.walls.filter((wall) => wall.external)
  if (external.length === 0) return new Map()
  const plan = arrange([
    ...outlines.flatMap(edgesOf),
    ...storey.incomplete.map(({ wall }): Line => ({ points: flatten(wall.path, false), closed: false })),
  ])
  const isOutdoors = (point: Point) => {
    const around = plan.faceAt(point)
    return !around || terraces.some((at) => contains(around, at))
  }
  return new Map(external.map((wall) => {
    const { offsets } = storey.bodies[storey.walls.indexOf(wall)]!
    const length = pathLength(wall.path)
    const looksOut = (offset: number) => {
      const seen = SAMPLES.flatMap((t) => {
        const { at, direction: [dx, dy] } = pointAt(wall.path, length * t)
        const point: Point = [at[0] - dy * offset, at[1] + dx * offset]
        return outlines.some((outline) => contains(outline, point)) ? [] : [isOutdoors(point)]
      })
      return seen.filter(Boolean).length * 2 > seen.length
    }
    return [wall.id, { left: looksOut(offsets[0]! + BESIDE), right: looksOut(offsets.at(-1)! - BESIDE) }]
  }))
}
