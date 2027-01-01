import { memo } from '../core/memo'
import type { Element, Id, Point, Project, Roof, Slab, Storey, Wall } from '../core/types'
import { find, heightOf } from '../core/values'
import { assemblyThickness, flatten, pointAt, pathLength, type WallShape } from '../plan'
import { arrange, edgesOf, type Line } from '../plan/arrangement'
import { outlineOf } from '../plan/body'
import { shapesOf } from '../plan/joints'
import { boxOf, contains, isInBox, type Box, type Polygon } from '../plan/polygon'
import { polygonOf, roomShapes } from '../plan/rooms'
import { passingOn } from '../plan/passing'
import { elementsOf, storeyWalls, wallShapes, wallsOn, type StoreyWalls } from '../plan/walls'
import { partsOfWall, type WallPart } from './parts'
import { isSloped, type Upright } from './roofs'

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

/** A wall that is made of something else above a height counts as two. */
export interface StandingWall extends Standing, Pick<WallPart, 'assembly' | 'layers' | 'offsets' | 'openings'> {
  wall: Wall
  /** The openings are counted from here. */
  base: number
  /** Nothing of its layers is seen from above. */
  isCapped: boolean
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
const keptJoined = memo<Storey, Joined>()
const keptPlaced = memo<Storey, Map<Id, PlacedWall>>()
const keptFaces = memo<Storey, Map<Id, Polygon>>()

/** With the walls that pass through the storey, so that its own walls end against them. */
function joinedWalls(project: Project, storey: Id): Joined {
  const all = wallsOn(project, storey)
  const terraces = elementsOf(project, storey, 'room').filter(({ use }) => use === 'terrace')
  return keptJoined(find(project.storeys, storey)!, [project.assemblies, project.globals, project.levels, ...all, ...terraces], () => {
    const walls = storeyWalls(project, storey)
    const outlines = shapesOf(walls.bodies, walls.joints).map(outlineOf)
    return { walls, outlines, outdoors: outdoorsOf(walls, outlines, terraces.map(({ at }) => at)) }
  })
}

/** The walls that stand on a storey, joined and cut by their openings. */
export function placedWalls(project: Project, storey: Id): Map<Id, PlacedWall> {
  const joined = joinedWalls(project, storey)
  return keptPlaced(find(project.storeys, storey)!, [joined, project.globals, ...elementsOf(project, storey, 'opening')], () => {
    const offsets = new Map(joined.walls.bodies.map((body) => [body.id, body.offsets]))
    return new Map([...wallShapes(project, joined.walls)].flatMap(([id, shape]) =>
      (find(project.elements, id)?.storey === storey ? [[id, { shape, offsets: offsets.get(id) ?? [] }]] : [])))
  })
}

/** The walls of a storey that have a volume. */
export function standingWalls(project: Project, storey: Id): StandingWall[] {
  const placed = placedWalls(project, storey)
  return elementsOf(project, storey, 'wall').flatMap((wall) => {
    const { shape } = placed.get(wall.id)!
    const made = shape.ok ? partsOfWall(project, wall, shape) : null
    return made ? made.parts.map(({ outline, assembly, layers, offsets, openings, low, high }) => ({
      wall, base: made.base, assembly, layers, offsets, openings, polygon: outline, box: boxOf(outline.outer), low, high, isCapped: made.cap?.low === high,
    })) : []
  })
}

/** The walls and the pillars of the whole building that have a volume. */
export const uprightsOf = (project: Project): Upright[] => [
  ...Object.keys(project.storeys).flatMap((storey) => standingWalls(project, storey))
    .map(({ wall, polygon, low, high }) => ({ id: wall.id, polygon, low, high, top: heightOf(project, wall.top)! })),
  ...Object.values(project.elements).flatMap((element) => {
    if (element.type !== 'pillar') return []
    const [polygon, low, high] = [polygonOf(element.outline), heightOf(project, element.base), heightOf(project, element.top)]
    return polygon && low !== undefined && high !== undefined ? [{ id: element.id, polygon, low, high, top: high }] : []
  }),
]

/** The slabs and the flat roofs of the whole building that have a volume. */
export function platesOf(project: Project): Plate[] {
  const isPlate = (element: Element): element is Slab | Roof =>
    element.type === 'slab' || (element.type === 'roof' && !isSloped(element))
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
  const around = (['room', 'wall', 'pillar', 'railing', 'limit', 'slab'] as const).flatMap((type): Element[] => elementsOf(project, storey, type))
  const { through, beside } = passingOn(project, storey)
  const inputs = [assemblies, globals, levels, settings.roomStep, ...around, ...through, ...beside]
  return keptFaces(find(project.storeys, storey)!, inputs, () => {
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
  const walls = outlines.map((outline) => ({ outline, box: boxOf(outline.outer) }))
  return new Map(external.map((wall) => {
    const { offsets } = storey.bodies[storey.walls.indexOf(wall)]!
    const length = pathLength(wall.path)
    const looksOut = (offset: number) => {
      const seen = SAMPLES.flatMap((t) => {
        const { at, direction: [dx, dy] } = pointAt(wall.path, length * t)
        const point: Point = [at[0] - dy * offset, at[1] + dx * offset]
        return walls.some(({ outline, box }) => isInBox(box, point) && contains(outline, point)) ? [] : [isOutdoors(point)]
      })
      return seen.filter(Boolean).length * 2 > seen.length
    }
    return [wall.id, { left: looksOut(offsets[0]! + BESIDE), right: looksOut(offsets.at(-1)! - BESIDE) }]
  }))
}
