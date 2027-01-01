import { capital, centimetres, elementName, elementNames, metres, of } from '../core/french'
import { lengthOf } from '../core/geometry'
import { flightsOf, placeAfter } from '../core/stairs'
import type { Height, Id, Opening, Project, Room, Roof, Slab, Stair, Wall, Warning } from '../core/types'
import { byId, clean, find, heightOf, resolve } from '../core/values'
import { pointAt } from '../core/path'
import { clearOf, facesOf } from './faces'
import { missesOf, type Miss } from './misses'
import { contains, type Polygon } from './polygon'
import { polygonOf, survey, type RoomShape } from './rooms'
import { assemblyThickness, elementsOf, joinedWalls, type JoinedWalls } from './walls'

/** What only the geometry can tell: rooms that have no area of their own, walls that cross, and stairs that do not fit the floors. */
export function planWarnings(project: Project, rooms: Map<Id, RoomShape>): Warning[] {
  const elements = Object.values(project.elements).sort(byId)
  const floors = elements.flatMap((element): Floor[] => {
    if (element.type !== 'slab' && (element.type !== 'roof' || Object.keys(element.slopes).length > 0)) return []
    const polygon = polygonOf(element.outline, element.holes)
    return polygon ? [{ element, polygon, top: heightOf(project, element.top), thickness: assemblyThickness(project, element.assembly) }] : []
  })
  return [
    ...openRooms(project, rooms),
    ...sharedSpaces(project, rooms),
    ...survey(project).flatMap(({ crossings }) => crossings.flatMap((pair) => crossingWalls(project, pair))),
    ...Object.keys(project.storeys).sort().flatMap((storey) => {
      const joined = joinedWalls(project, storey)
      return [...missesOf(joined).flatMap((miss) => missedCorner(project, miss)), ...buriedOpenings(project, joined, elementsOf(project, storey, 'opening'))]
    }),
    ...elements.flatMap((element) => (element.type === 'stair' ? stairWarnings(project, element, floors) : [])),
  ]
}

const roomOf = (project: Project, id: Id) => find(project.elements, id) as Room

function openRooms(project: Project, rooms: Map<Id, RoomShape>): Warning[] {
  return [...rooms.values()].filter(({ boundary, missing }) => !boundary && missing.length === 0).map(({ id }) => ({
    id: `open-room:${id}`,
    text: `La surface ${of(elementName(project, roomOf(project, id)))} ne peut pas être calculée : son contour n'est pas fermé, ou son repère est dans un mur.`,
    concerns: [id],
  }))
}

function sharedSpaces(project: Project, rooms: Map<Id, RoomShape>): Warning[] {
  const left = [...rooms.values()].flatMap(({ id, boundary }) => (boundary ? [{ room: roomOf(project, id), boundary }] : []))
  const found: Warning[] = []
  for (let first = left.shift(); first; first = left.shift()) {
    const { room, boundary } = first
    const others = left.filter((other) =>
      other.room.storey === room.storey && contains(boundary, other.room.at) && contains(other.boundary, room.at))
    if (others.length === 0) continue
    for (const other of others) left.splice(left.indexOf(other), 1)
    const together = [room, ...others.map((other) => other.room)]
    found.push({
      id: `same-space:${together.map(({ id }) => id).join(':')}`,
      text: `${capital(elementNames(project, together))} sont dans le même espace : sa surface est comptée plusieurs fois.`,
      concerns: together.map(({ id }) => id),
    })
  }
  return found
}

/** Two walls that can meet, or null when one of them starts above the other. */
function beside(project: Project, pair: [Id, Id]): [Wall, Wall] | null {
  const [a, b] = pair.map((id) => find(project.elements, id) as Wall) as [Wall, Wall]
  const isAbove = (base: Height, top: Height) => {
    const [bottom, end] = [heightOf(project, base), heightOf(project, top)]
    return bottom !== undefined && end !== undefined && bottom >= end
  }
  return isAbove(a.base, b.top) || isAbove(b.base, a.top) ? null : [a, b]
}

function missedCorner(project: Project, { walls: pair, isOpen, by }: Miss): Warning[] {
  const walls = beside(project, pair)
  if (!walls) return []
  return [{
    id: `missed:${pair.join(':')}`,
    text: `${capital(elementNames(project, walls))} ${isOpen ? `ne se touchent pas : il reste ${by.map(centimetres).join(' et ')} entre eux.` : `ne se rejoignent pas exactement à leur angle : l'écart est de ${by.map(centimetres).join(' et ')}.`}`,
    concerns: pair,
  }]
}

function crossingWalls(project: Project, pair: [Id, Id]): Warning[] {
  const walls = beside(project, pair)
  if (!walls) return []
  return [{
    id: `crossing:${pair.join(':')}`,
    text: `${capital(elementNames(project, walls))} se traversent : arrêtez l'un des deux contre l'autre, sinon leur partie commune est comptée deux fois.`,
    concerns: pair,
  }]
}

interface Floor {
  element: Slab | Roof
  polygon: Polygon
  top: number | undefined
  thickness: number | undefined
}

/** Less than this is only rounding. */
const EXACT = 0.001
const SAMPLES = [0, 0.25, 0.5, 0.75, 1]

/** The openings that stand in part where their wall is in the thickness of another one. */
function buriedOpenings(project: Project, { walls, bodies, pieces }: JoinedWalls, openings: readonly Opening[]): Warning[] {
  return openings.flatMap((opening): Warning[] => {
    const i = walls.findIndex(({ id }) => id === opening.wall)
    const [from, width] = [resolve(project, opening.position), resolve(project, opening.width) ?? 0]
    if (i < 0 || from === undefined) return []
    const clear = clearOf(facesOf(bodies[i]!, pieces[i]!))
    // Past the end of its own wall, something else is said.
    const [start, end] = [Math.max(0, from), Math.min(lengthOf(walls[i]!.path), from + width)]
    const inside = Math.max(clear.from - start, end - clear.to)
    if (inside <= EXACT || end < start) return []
    return [{
      id: `buried:${opening.id}`,
      text: `${capital(elementName(project, opening))} entre de ${metres(inside)} dans l'épaisseur d'un autre mur.`,
      concerns: [opening.id, opening.wall],
    }]
  })
}

/** Nothing is said about a floor whose height is unknown. */
function stairWarnings(project: Project, stair: Stair, floors: Floor[]): Warning[] {
  const [from, to] = [heightOf(project, stair.from), heightOf(project, stair.to)]
  const length = lengthOf(stair.path)
  if (from === undefined || to === undefined || clean(to - from) <= 0 || length === 0) return []
  const near = project.settings.tolerance.length + 0.001
  const name = capital(elementName(project, stair))
  const found: Warning[] = []

  const arrival = pointAt(stair.path, length).at
  const isFloorThere = floors.some(({ polygon, top }) => (top === undefined || Math.abs(top - to) <= near) && contains(polygon, arrival, near))
  if (!isFloorThere) {
    found.push({ id: `no-floor:${stair.id}`, text: `${name} arrive à ${metres(to)}, mais aucun plancher n'est à cet endroit.`, concerns: [stair.id] })
  }

  const placeAt = climbOf(project, stair, length)
  for (const { element, polygon, top, thickness } of floors) {
    if (top === undefined || thickness === undefined) continue
    // The part of the stair that is as high as the floor, between its underside and its top.
    const [start, end] = [top - thickness, top].map((height) => placeAt(Math.min(1, Math.max(0, (height - from) / (to - from))))) as [number, number]
    const isInFloor = end > start && SAMPLES.some((t) => contains(polygon, pointAt(stair.path, start + (end - start) * t).at, -near))
    if (!isInFloor) continue
    found.push({
      id: `through-floor:${stair.id}:${element.id}`,
      text: `${name} traverse ${elementName(project, element)} : il y manque une trémie.`,
      concerns: [stair.id, element.id],
    })
  }
  return found
}

/** Where a stair has reached a part of its height, along its path. */
function climbOf(project: Project, stair: Stair, length: number): (part: number) => number {
  const [width, risers] = [resolve(project, stair.width), resolve(project, stair.risers)]
  const shared = width === undefined || risers === undefined || risers < 2 ? undefined : flightsOf(stair, width, risers)
  // While its landings have no place, its slope counts as even.
  if (!shared || 'reason' in shared || shared.flights.length === 1) return (part) => length * part
  return (part) => placeAfter(shared, part * (risers! - 1))
}
