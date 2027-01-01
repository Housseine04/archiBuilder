import { capital, distance, elementName, elementNames, entryName, metres, of } from '../core/french'
import { lengthOf } from '../core/geometry'
import { memo } from '../core/memo'
import { roomName } from '../core/room-names'
import { flightsOf, placeAfter } from '../core/stairs'
import { sizesOf } from '../core/opening'
import type { Height, Id, Opening, Point, Project, Room, Roof, Slab, Stair, Wall, Warning } from '../core/types'
import { byId, clean, find, heightOf, resolve } from '../core/values'
import { pointAt } from '../core/path'
import { union } from './arrangement'
import { clearOf, facesOf } from './faces'
import { missesOf, type Miss } from './misses'
import { openHoles } from './open-holes'
import { contains, type Polygon } from './polygon'
import { polygonOf, survey, type RoomShape } from './rooms'
import { assemblyThickness, elementsOf, joinedWalls, type JoinedWalls } from './walls'

/** What only the geometry can tell: rooms that have no area of their own, walls that cross, and stairs that do not fit the floors. */
export function planWarnings(project: Project, rooms: Map<Id, RoomShape>): Warning[] {
  const all = Object.values(project.elements)
  const stairs = all.filter((element) => element.type === 'stair').sort(byId)
  const floors = all.filter((element) => element.type === 'slab' || element.type === 'roof').sort(byId).flatMap((element): Floor[] => {
    if (element.type !== 'slab' && (element.type !== 'roof' || Object.keys(element.slopes).length > 0)) return []
    const polygon = polygonOf(element.outline, element.holes)
    return polygon ? [{ element, polygon, top: heightOf(project, element.top), thickness: assemblyThickness(project, element.assembly) }] : []
  })
  return [
    ...openRooms(project, rooms),
    ...sharedSpaces(project, rooms),
    ...openHoles(project, rooms),
    ...crossingPairs(project).flatMap((pair) => crossingWalls(project, pair)),
    ...missedPairs(project).flatMap((miss) => missedCorner(project, miss)),
    ...Object.keys(project.storeys).sort().flatMap((storey) => noFacade(project, storey, rooms)),
    ...Object.keys(project.storeys).sort().flatMap((storey) => {
      const [joined, openings] = [joinedWalls(project, storey), elementsOf(project, storey, 'opening')]
      return keptBuried(joined, [project.globals, project.storeys, ...openings], () => buriedOpenings(project, joined, openings))
    }),
    ...stairs.flatMap((stair) => stairWarnings(project, stair, floors)),
  ]
}

/** A storey whose walls are what they were has the same corners and the same buried openings. */
const keptMisses = memo<JoinedWalls, Miss[]>()
const keptBuried = memo<JoinedWalls, Warning[]>()

const roomOf = (project: Project, id: Id) => find(project.elements, id) as Room

/** Two walls that pass through several storeys are found on each of them. */
const crossingPairs = (project: Project): Array<[Id, Id]> =>
  [...new Map(survey(project).flatMap(({ crossings }) => crossings.map((pair) => [pair.join(':'), pair]))).values()]
const missedPairs = (project: Project): Miss[] =>
  [...new Map(Object.keys(project.storeys).sort().map((storey) => joinedWalls(project, storey))
    .flatMap((joined) => keptMisses(joined, [], () => missesOf(joined)).map((miss) => [miss.walls.join(':'), miss]))).values()]

function openRooms(project: Project, rooms: Map<Id, RoomShape>): Warning[] {
  return [...rooms.values()].filter(({ boundary, missing }) => !boundary && missing.length === 0).map(({ id }) => {
    const room = roomOf(project, id)
    const what = room.use === 'void' ? 'La place' : 'La surface'
    return {
      id: `open-room:${id}`,
      text: `${what} ${of(roomName(project, room))} ne peut pas être calculée : son contour n'est pas fermé, ou son repère est dans un mur.`,
      concerns: [id],
    }
  })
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
      text: `${capital(elementNames(project, together))} sont dans le même espace : ${together.some(({ use }) => use === 'void') ? "rien n'y sépare le vide du plancher" : 'sa surface est comptée plusieurs fois'}.`,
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
    text: `${capital(elementNames(project, walls))} ${isOpen ? `ne se touchent pas : il reste ${by.map(distance).join(' et ')} entre eux.` : `ne se rejoignent pas exactement à leur angle : l'écart est de ${by.map(distance).join(' et ')}.`}`,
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

/** A storey with a room between walls of which none is external: its outside dimensions and its façades are missing on the sheets. */
function noFacade(project: Project, storey: Id, rooms: Map<Id, RoomShape>): Warning[] {
  const isInside = ({ id, boundary }: RoomShape) => boundary !== null && roomOf(project, id).storey === storey && roomOf(project, id).use === 'interior'
  const { walls, outlines } = joinedWalls(project, storey)
  if (walls.length === 0 || walls.some(({ external }) => external) || ![...rooms.values()].some(isInside)) return []
  const around = union(outlines).flatMap(({ outer }) => outer.map(([x, y], i): Point => [(x + outer.at(i - 1)![0]) / 2, (y + outer.at(i - 1)![1]) / 2]))
  return [{
    id: `no-facade:${storey}`,
    text: `Aucun mur de ${entryName(project, 'storeys', storey)} n'est extérieur : ses plans n'ont ni cotes extérieures ni façades.`,
    concerns: walls.filter((_, i) => around.some((at) => contains(outlines[i]!, at, EXACT))).map(({ id }) => id),
  }]
}

/** Nothing is said about a floor whose height is unknown. */
function stairWarnings(project: Project, stair: Stair, floors: Floor[]): Warning[] {
  const [from, to] = [heightOf(project, stair.from), heightOf(project, stair.to)]
  const length = lengthOf(stair.path)
  if (from === undefined || to === undefined || clean(to - from) <= 0 || length === 0) return []
  const near = project.settings.tolerance.length + 0.001
  const name = capital(elementName(project, stair))
  const found: Warning[] = []

  const { at: arrival, direction: [dx, dy] } = pointAt(stair.path, length)
  const isFloorAt = (point: Point) => floors.some(({ polygon, top }) => (top === undefined || Math.abs(top - to) <= near) && contains(polygon, point, near))
  const isFloorBehind = (thickness: number) => isFloorAt([arrival[0] + dx * (thickness + near), arrival[1] + dy * (thickness + near)])
  if (!isFloorAt(arrival) && !doorwaysAt(project, arrival, to, near).some(isFloorBehind)) {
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

/** The thickness of each wall that has an opening at a point, with its sill at a height: a stair can arrive in it. */
function doorwaysAt(project: Project, [x, y]: Point, height: number, near: number): number[] {
  return Object.values(project.elements).flatMap((element) => {
    const wall = element.type === 'opening' ? find(project.elements, element.wall) : undefined
    if (element.type !== 'opening' || wall?.type !== 'wall') return []
    const [base, position, width, thickness] = [heightOf(project, wall.base), resolve(project, element.position), resolve(project, element.width), assemblyThickness(project, wall.assembly)]
    const { sill } = sizesOf(project, element)
    if (base === undefined || position === undefined || width === undefined || thickness === undefined || sill === undefined) return []
    if (Math.abs(base + sill - height) > near) return []
    const { at: [mx, my] } = pointAt(wall.path, position + width / 2)
    return Math.hypot(mx - x, my - y) <= Math.hypot(width / 2, thickness) + near ? [thickness] : []
  })
}

/** Where a stair has reached a part of its height, along its path. */
function climbOf(project: Project, stair: Stair, length: number): (part: number) => number {
  const shared = flightsOf(project, stair)
  // While its landings have no place, its slope counts as even.
  if (!shared || 'reason' in shared || shared.flights.length === 1) return (part) => length * part
  const risers = shared.flights.reduce((sum, flight) => sum + flight.risers, 0)
  return (part) => placeAfter(shared, part * (risers - 1))
}
