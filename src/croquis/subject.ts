import { highestPoint } from '../core/highest'
import { segmentsOf } from '../core/path'
import type { CroquisChoices, Id, Opening, Point, Project, Storey } from '../core/types'
import { heightOf, known } from '../core/values'
import { pathLength, pointAt, type Polygon } from '../plan'
import { contains } from '../plan/polygon'
import { elementsOf } from '../plan/walls'
import { outdoorSides, placedWalls, roomFaces } from '../shapes/storeys'
import type { Shape } from '../shapes/types'
import type { Place, Volume } from './eye'
import { volumesOf } from './scene'
import { sunOf, type Sun } from './sunlight'
import { handOf } from './tools'
import type { Hand } from './types'

/** A building beside the project, in project axes. Its height is counted from level 0,00, and null when nobody knows it. */
export interface Neighbour {
  footprint: Polygon[]
  height: number | null
}

/** What the six croquis are drawn from, found once. */
export interface Subject {
  project: Project
  shapes: ReadonlyMap<Id, Shape>
  volumes: Volume[]
  /** Without what one can only see from inside. */
  outer: Volume[]
  hand: Hand
  choices: CroquisChoices
  neighbours: readonly Neighbour[]
  storeys: FloorOf[]
  bays: Bay[]
  sides: Side[]
  /** Null while a height is unknown. */
  top: number | null
  north: number | null
  sun: Sun | null
}

/** A storey whose level is known. From the lowest to the highest. */
export interface FloorOf {
  storey: Storey
  level: number
  /** The level of the storey above, or the top of the building. Null when unknown. */
  ceiling: number | null
  /** Closed rooms and terraces, up to their faces. */
  rooms: ReadonlyMap<Id, Polygon>
}

/** An opening between inside and outside, with a known size. */
export interface Bay {
  opening: Opening
  /** The middle of it, on the outside face. */
  at: Place
  /** Towards the outside, length 1. */
  out: Point
  width: number
  low: number
  high: number
  /** Most of it is glass. */
  isGlazed: boolean
  area: number
  /** On the plan. */
  polygon: Polygon
  /** The room just inside. */
  room: Id | null
}

/** Everything of the outside that looks in one direction. */
export interface Side {
  out: Point
  /** Of the walls, openings included, and of the glass. */
  area: number
  glazed: number
}

/** How far behind an opening one is surely in the room, in metres. */
const INSIDE = 0.5

export function subjectOf(project: Project, shapes: ReadonlyMap<Id, Shape>, neighbours: readonly Neighbour[] = []): Subject {
  const choices = project.settings.croquis ?? {}
  const top = highestPoint(project)
  const levels = Object.values(project.storeys).flatMap((storey) => {
    const level = heightOf(project, { level: storey.level })
    return level === undefined ? [] : [{ storey, level, rooms: roomFaces(project, storey.id) }]
  }).sort((a, b) => a.level - b.level)
  const storeys = levels.map((one, i): FloorOf => ({ ...one, ceiling: levels[i + 1]?.level ?? top }))
  const bays = storeys.flatMap((storey) => baysOf(project, storey))
  const volumes = volumesOf(shapes.values())
  const within = indoors(project, storeys)
  return {
    project, shapes, neighbours, choices, storeys, top, bays,
    sides: sidesOf(project, storeys, bays),
    volumes, outer: volumes.filter(({ id }) => !within.has(id)),
    hand: handOf(choices),
    north: known(project.settings.north) ?? null,
    sun: sunOf(project),
  }
}

/** Places along a wall where both its sides are looked at. */
const BESIDE = [0.1, 0.5, 0.9]

/** Walls between two rooms, what is in them, and stairs in a closed room. Glass is drawn dark, so nobody sees them from outside. */
function indoors(project: Project, storeys: readonly FloorOf[]): Set<Id> {
  const within = new Set<Id>()
  for (const { storey, rooms } of storeys) {
    const closed = [...rooms].flatMap(([id, boundary]) => {
      const room = project.elements[id]
      return room?.type === 'room' && room.use !== 'terrace' ? [boundary] : []
    })
    const isIn = (point: Point) => closed.some((room) => contains(room, point))
    for (const [id, { shape, offsets }] of placedWalls(project, storey.id)) {
      const wall = project.elements[id]
      if (!shape.ok || wall?.type !== 'wall') continue
      const length = pathLength(wall.path)
      const beside = BESIDE.flatMap((t) => [offsets[0]! + 0.05, offsets.at(-1)! - 0.05].map((aside): Point => {
        const { at: [x, y], direction: [dx, dy] } = pointAt(wall.path, length * t)
        return [x - dy * aside, y + dx * aside]
      }))
      if (beside.every(isIn)) within.add(id)
    }
    for (const { id, wall } of elementsOf(project, storey.id, 'opening')) if (within.has(wall)) within.add(id)
    for (const { id, path } of elementsOf(project, storey.id, 'stair')) if (path.points.every(isIn)) within.add(id)
  }
  return within
}

function baysOf(project: Project, { storey, rooms }: FloorOf): Bay[] {
  const [placed, outdoors] = [placedWalls(project, storey.id), outdoorSides(project, storey.id)]
  return elementsOf(project, storey.id, 'wall').flatMap((wall) => {
    const [own, sides, base] = [placed.get(wall.id), outdoors.get(wall.id), heightOf(project, wall.base)]
    if (!own?.shape.ok || !sides || base === undefined || sides.left === sides.right) return []
    const face = sides.left ? own.offsets[0]! : own.offsets.at(-1)!
    return own.shape.openings.flatMap(({ id, from, to, sill, head, polygon }): Bay[] => {
      const opening = project.elements[id]
      if (opening?.type !== 'opening' || opening.kind === 'void') return []
      const { at: [x, y], direction: [dx, dy] } = pointAt(wall.path, (from + to) / 2)
      const out: Point = sides.left ? [-dy, dx] : [dy, -dx]
      const at: Place = [x - dy * face, y + dx * face, base + (sill + head) / 2]
      const depth = Math.abs(own.offsets[0]! - own.offsets.at(-1)!) + INSIDE
      const inside: Point = [at[0] - out[0] * depth, at[1] - out[1] * depth]
      const room = [...rooms].find(([, boundary]) => contains(boundary, inside))?.[0] ?? null
      return [{
        opening, at, out, polygon, room, width: to - from, low: base + sill, high: base + head,
        isGlazed: opening.kind !== 'door', area: (to - from) * (head - sill),
      }]
    })
  })
}

/** Walls whose directions differ by less than this are one side, as a cosine. */
const SAME_SIDE = Math.cos((8 * Math.PI) / 180)

function sidesOf(project: Project, storeys: readonly FloorOf[], bays: readonly Bay[]): Side[] {
  const sides: Side[] = []
  const sideOf = (out: Point) => {
    const found = sides.find((side) => side.out[0] * out[0] + side.out[1] * out[1] > SAME_SIDE)
    if (found) return found
    const made: Side = { out, area: 0, glazed: 0 }
    sides.push(made)
    return made
  }
  for (const { storey } of storeys) {
    const outdoors = outdoorSides(project, storey.id)
    for (const wall of elementsOf(project, storey.id, 'wall')) {
      const [faces, base, top] = [outdoors.get(wall.id), heightOf(project, wall.base), heightOf(project, wall.top)]
      if (!faces || faces.left === faces.right || base === undefined || top === undefined) continue
      for (const { from: [ax, ay], to: [bx, by], length } of segmentsOf(wall.path, false)) {
        const out: Point = faces.left ? [(ay - by) / length, (bx - ax) / length] : [(by - ay) / length, (ax - bx) / length]
        sideOf(out).area += length * (top - base)
      }
    }
  }
  for (const { out, area, isGlazed } of bays) if (isGlazed) sideOf(out).glazed += area
  return sides
}

/** The way in: doors on the lowest storey that is not under the ground, the widest one first. */
export function entrancesOf({ bays, storeys }: Subject): Bay[] {
  const ground = storeys.find(({ level }) => level >= 0)?.storey.id
  return bays.filter(({ opening }) => opening.kind === 'door' && opening.storey === ground)
    .sort((a, b) => Number(!!b.opening.leaf?.double) - Number(!!a.opening.leaf?.double) || b.area - a.area)
}

export const roomName = (project: Project, id: Id | null): string | null => {
  const room = id === null ? undefined : project.elements[id]
  return room?.type === 'room' && room.name ? room.name : null
}
