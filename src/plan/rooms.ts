import { memo } from '../core/memo'
import { lengthOf } from '../core/geometry'
import { pointAt } from '../core/path'
import type { Element, Id, Project, Storey } from '../core/types'
import { find, groupBy } from '../core/values'
import { where } from './arrangement'
import { outlineOf } from './body'
import { crossingsOf } from './crossings'
import { shapesOf } from './joints'
import { withoutRepeats, type Missing } from './missing'
import { passingOn } from './passing'
import { area, boxesMeet, boxOf, contains, type Polygon } from './polygon'
import { spacesOf } from './spaces'
import { stairwellsOf } from './stairwells'
import type { UnderRoofs } from './under-roofs'
import { elementsOf, storeyWalls, type StoreyWalls } from './walls'

export { polygonOf } from './rings'

export interface RoomShape {
  id: Id
  /**
   * The faces that surround the room, up to the finished faces while `settings.areaRule` is not chosen.
   * Null when the room is open, when its point lies in a wall or a pillar, or when a thickness around it is in `missing`.
   */
  boundary: Polygon | null
  /** Null as well while `settings.areaRule` is not chosen, and always for a void. */
  area: number | null
  /** The places of stairs, when `settings.stairsInRooms` leaves them out of the area. */
  stairs?: Polygon[]
  /** The settings that are not chosen and that would change the area. */
  undecided?: Array<'roomStep' | 'stairsInRooms'>
  /** Only when a sloped roof changes the area. `projectRooms` counts it. */
  under?: UnderRoofs
  /** The unknown values that the area depends on. */
  missing: Missing[]
}

/** In square metres: less is the trace of a calculation. */
const NOTHING = 1e-4

/** The rooms of a storey. `outlines` are those of its walls. */
export function roomShapes(project: Project, storeyId: Id, storey: StoreyWalls, outlines: Polygon[]): RoomShape[] {
  const rooms = elementsOf(project, storeyId, 'room')
  if (rooms.length === 0) return []
  const { areaRule, roomStep, stairsInRooms } = project.settings
  const spaceAt = spacesOf(project, storeyId, storey, outlines)
  const stairwells = stairwellsOf(project, storeyId)

  return rooms.map((room): RoomShape => {
    const { id, at, use } = room
    const space = spaceAt(use, at)
    if (!space || space.missing.length > 0) return { id, boundary: null, area: null, missing: space?.missing ?? [] }
    const { boundary, floorAt } = space
    if (use === 'void') return { id, boundary, area: null, missing: [] }

    const inside = stairwells.filter(({ stair, place }) => !place && contains(boundary, pointAt(stair.path, lengthOf(stair.path) / 2).at))
    const stairs = placesIn(boundary, stairwells.flatMap(({ place }) => place ?? []))
    const floor = floorAt(at)?.height
    const isStepped = roomStep === undefined || roomStep.status === 'unknown'
    const undecided: RoomShape['undecided'] = [
      ...(isStepped && rooms.some((other) => contains(boundary, other.at) && floorAt(other.at)?.height !== floor) ? ['roomStep' as const] : []),
      ...(stairsInRooms === undefined && (stairs.length > 0 || inside.length > 0) ? ['stairsInRooms' as const] : []),
    ]
    const isLeftOut = stairsInRooms === false
    const missing = isLeftOut ? withoutRepeats(inside.flatMap((one) => one.missing)) : []
    const left = isLeftOut ? stairs.reduce((rest, place) => rest - area(place), area(boundary)) : area(boundary)
    return {
      id, boundary, area: areaRule === null || missing.length > 0 ? null : left,
      ...(isLeftOut && stairs.length > 0 && { stairs }),
      ...(undecided.length > 0 && { undecided }),
      missing,
    }
  })
}

/** The parts of a room that some places take, each counted once. */
function placesIn(boundary: Polygon, all: Polygon[]): Polygon[] {
  const around = boxOf(boundary.outer)
  const places = all.filter(({ outer }) => boxesMeet(around, boxOf(outer)))
  if (places.length === 0) return []
  return where([boundary, ...places], (point) => contains(boundary, point) && places.some((place) => contains(place, point)))
    .filter((part) => area(part) > NOTHING)
}

interface Surveyed {
  rooms: RoomShape[]
  /** The pairs of walls that pass through each other in plan. */
  crossings: [Id, Id][]
}

const kept = memo<Storey, Surveyed>()

/** Every storey of the building. One is worked out again only when something that can bound its rooms has changed. */
export function survey(project: Project): Surveyed[] {
  const { assemblies, globals, levels, settings } = project
  const all = Object.values(project.elements).filter(isAroundRooms)
  const onStorey = groupBy(all, (element) => element.storey)
  const stairs = all.filter(({ type }) => type === 'stair')
  return Object.values(project.storeys).map((entry) => {
    const own = onStorey.get(entry.id) ?? []
    const { through, beside } = passingOn(project, entry.id)
    const inputs = [
      assemblies, globals, levels, settings.areaRule, settings.roomStep, settings.stairsInRooms, ...own, ...through, ...beside, ...stairs,
    ]
    return kept(entry, inputs, () => {
      const storey = storeyWalls(project, entry.id)
      const outlines = shapesOf(storey.bodies, storey.joints).map(outlineOf)
      // A wall that only passes here is looked at on its own storey.
      const crossings = crossingsOf(outlines.map((outline, i) => ({ id: storey.walls[i]!.id, outline })))
        .filter((pair) => pair.some((id) => find(project.elements, id)?.storey === entry.id))
      return { rooms: roomShapes(project, entry.id, storey, outlines), crossings }
    })
  })
}

const isAroundRooms = ({ type }: Element) =>
  type === 'wall' || type === 'pillar' || type === 'railing' || type === 'limit' || type === 'slab' || type === 'room' || type === 'stair'
