import { memo } from '../core/memo'
import { flatten } from '../core/path'
import type { Element, Id, Path, Point, Project } from '../core/types'
import { groupBy, heightOf } from '../core/values'
import { arrange, edgesOf, union, type Arrangement, type Line } from './arrangement'
import { outlineOf } from './body'
import { crossingsOf } from './crossings'
import { shapesOf } from './joints'
import { withoutRepeats, type Missing } from './missing'
import { area, boxesMeet, boxOf, contains, signedArea, type Polygon } from './polygon'
import { elementsOf, joinedWalls, structureOf, type JoinedWalls } from './walls'

export interface RoomShape {
  id: Id
  /**
   * The faces that surround the room, up to the finished faces while `settings.areaRule` is not chosen.
   * Null when the room is open, when its point lies in a wall or a pillar, or when `missing` is not empty.
   */
  boundary: Polygon | null
  /** Of its floor: the holes around stairs and voids do not count. Null as well while `settings.areaRule` is not chosen. */
  area: number | null
  /** The unknown thicknesses that the room depends on. */
  missing: Missing[]
}

/** Railings and walls without thickness run a little past their ends, so that they close against what they touch. */
const PAST = 0.001

/** The rooms of a storey. */
export function roomShapes(project: Project, storeyId: Id, storey: JoinedWalls): RoomShape[] {
  const rooms = elementsOf(project, storeyId, 'room')
  if (rooms.length === 0) return []
  const rule = project.settings.areaRule
  const walls =
    rule === 'structure-faces'
      ? shapesOf(structureOf(project, storey), storey.joints).map(outlineOf)
      : storey.outlines
  const pillars = elementsOf(project, storeyId, 'pillar').flatMap(({ outline }) => polygonOf(outline) ?? [])
  const solids = [...walls, ...pillars]
  const interior = [
    ...solids.flatMap(edgesOf),
    ...storey.incomplete.map(({ wall }, owner): Line => ({ points: openLine(wall.path), closed: false, owner })),
  ]

  const openAt = openingsIn(project, storeyId)
  const plans: { interior?: Arrangement; terrace?: Arrangement } = {}
  return rooms.map((room) => {
    const { id, at, use } = room
    const none = { id, boundary: null, area: null, missing: [] }
    if (solids.some((solid) => contains(solid, at))) return none
    const plan = (plans[use] ??= arrange(
      use === 'terrace' ? [...interior, ...terraceEdges(project, storeyId)] : interior,
    ))
    const boundary = plan.faceAt(at)
    if (!boundary) return none
    const missing = withoutRepeats(
      storey.incomplete.flatMap((entry, owner) =>
        plan.midpointsOf(owner).some((point) => contains(boundary, point, 1e-6)) ? entry.missing : [],
      ),
    )
    if (missing.length > 0) return { ...none, missing }
    return { id, boundary, area: rule === null ? null : area(boundary) - (use === 'terrace' ? 0 : openAt(boundary)), missing }
  })
}

/** How much of a place has no floor under it, because a slab is pierced there and no other one fills the hole. Terraces already end at the edges of the slabs. */
function openingsIn(project: Project, storeyId: Id): (place: Polygon) => number {
  const slabs = elementsOf(project, storeyId, 'slab')
  const floors = slabs.flatMap(({ outline, holes }) => polygonOf(outline, holes) ?? [])
  const holes = slabs.flatMap((slab) => slab.holes.flatMap((hole) => polygonOf(hole) ?? []))
  return (place) => {
    const box = boxOf(place.outer)
    const near = holes.filter((hole) => boxesMeet(boxOf(hole.outer), box))
    if (near.length === 0) return 0
    const isOpen = (at: Point) => contains(place, at) && near.some((hole) => contains(hole, at)) && !floors.some((floor) => contains(floor, at))
    return arrange([place, ...near, ...floors].flatMap(edgesOf)).faces().reduce((sum, { polygon, inside }) => sum + (isOpen(inside) ? area(polygon) : 0), 0)
  }
}

interface Surveyed {
  rooms: RoomShape[]
  /** The pairs of walls that pass through each other in plan. */
  crossings: [Id, Id][]
}

const kept = memo<Element, Surveyed>()

/** Every storey of the building. One is worked out again only when something that can bound its rooms has changed. */
export function survey(project: Project): Surveyed[] {
  const { assemblies, globals, levels, settings } = project
  const storeys = groupBy(Object.values(project.elements).filter(isAroundRooms), (element) => element.storey)
  return [...storeys].map(([id, elements]) => {
    return kept(elements[0]!, [assemblies, globals, levels, settings.areaRule, ...elements], () => {
      const storey = joinedWalls(project, id)
      const crossings = crossingsOf(storey.outlines.map((outline, i) => ({ id: storey.walls[i]!.id, outline })))
      return { rooms: roomShapes(project, id, storey), crossings }
    })
  })
}

export function projectRooms(project: Project): Map<Id, RoomShape> {
  return new Map(survey(project).flatMap(({ rooms }) => rooms.map((room) => [room.id, room])))
}

const isAroundRooms = ({ type }: Element) =>
  type === 'wall' || type === 'pillar' || type === 'railing' || type === 'slab' || type === 'room'

/** Railings, and the outer edges of the slabs. Slabs side by side at the same height count as one. */
export function terraceEdges(project: Project, storeyId: Id): Line[] {
  const railings = elementsOf(project, storeyId, 'railing').map(
    ({ path }): Line => ({ points: openLine(path), closed: false }),
  )
  const floors = new Map<string, Polygon[]>()
  for (const { top, outline, holes } of elementsOf(project, storeyId, 'slab')) {
    const polygon = polygonOf(outline, holes)
    if (!polygon) continue
    const key = heightOf(project, top)?.toFixed(3) ?? JSON.stringify([top.level, top.offset])
    floors.set(key, [...(floors.get(key) ?? []), polygon])
  }
  return [...railings, ...[...floors.values()].flatMap(union).flatMap(edgesOf)]
}

export function polygonOf(outline: Path, holes: Path[] = []): Polygon | null {
  const outer = ring(outline, 1)
  if (!outer) return null
  return { outer, holes: holes.flatMap((hole) => [ring(hole, -1) ?? []]).filter((points) => points.length > 0) }
}

function ring(path: Path, turn: 1 | -1): Point[] | null {
  const points = flatten(path, true)
  const size = signedArea(points)
  if (Math.abs(size) < 1e-9) return null
  return Math.sign(size) === turn ? points : points.reverse()
}

function openLine(path: Path): Point[] {
  const points = flatten(path, false)
  if (points.length < 2) return points
  const past = ([x, y]: Point, [fromX, fromY]: Point): Point => {
    const scale = PAST / Math.hypot(x - fromX, y - fromY)
    return [x + (x - fromX) * scale, y + (y - fromY) * scale]
  }
  return [past(points[0]!, points[1]!), ...points, past(points.at(-1)!, points.at(-2)!)]
}
