import type { CroquisChoices, Id, Opening, Point, Project, Storey } from '../core/types'
import { heightOf, known } from '../core/values'
import type { Digger } from '../ground'
import type { Polygon } from '../plan'
import { where } from '../plan/arrangement'
import { area, contains } from '../plan/polygon'
import { topOfBuilding } from '../shapes/roofs'
import { roomFaces } from '../shapes/storeys'
import type { Shape } from '../shapes/types'
import type { Place, Volume } from './eye'
import { landAround, type Land } from './land'
import { baysOf, closedRooms, indoors, sidesOf } from './outside'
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
  land: Land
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
  /** The level of the storey over it, or the top of what covers it. Null when unknown. */
  ceiling: number | null
  /** Closed rooms, voids and terraces, up to their faces. */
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

/** `dig` makes the ground on which the building stands. */
export function subjectOf(project: Project, shapes: ReadonlyMap<Id, Shape>, dig: Digger, neighbours: readonly Neighbour[] = []): Subject {
  const choices = project.settings.croquis ?? {}
  const top = topOfBuilding(project)
  const volumes = volumesOf(shapes.values())
  const land = landAround(project, dig, Math.min(0, ends(volumes)[0]) - 1)
  const storeys = storeysOf(project, shapes, top)
  const isClosed = closedRooms(project, storeys)
  const bays = storeys.flatMap((storey) => baysOf(project, storey, isClosed))
  const within = indoors(project, storeys, isClosed)
  return {
    project, shapes, neighbours, land, choices, storeys, top, bays,
    sides: sidesOf(project, storeys, bays, land, isClosed),
    volumes, outer: volumes.filter(({ id }) => !within.has(id)),
    hand: handOf(choices),
    north: known(project.settings.north) ?? null,
    sun: sunOf(project),
  }
}

/** Two storeys whose levels are closer stand beside each other. In metres. */
const BESIDE = 1
/** Smaller than this, two storeys only touch. In square metres. */
const LEAST = 0.5

function storeysOf(project: Project, shapes: Subject['shapes'], top: number | null): FloorOf[] {
  const all = Object.values(project.storeys).flatMap((storey) => {
    const level = heightOf(project, { level: storey.level })
    return level === undefined ? [] : [{ storey, level, rooms: roomFaces(project, storey.id) }]
  }).sort((a, b) => a.level - b.level)
  return all.map((one, i): FloorOf => {
    const over = all.slice(i + 1).find((other) => other.level - one.level > BESIDE && isOver(other, one))
    const own = [...shapes.values()].filter(({ type, storey }) => storey === one.storey.id && type !== 'item' && type !== 'opening' && type !== 'stair').flatMap(({ pieces }) => pieces)
    return { ...one, ceiling: over?.level ?? (i === all.length - 1 || own.length === 0 ? top : ends(own)[1]) }
  })
}

/** Storeys of which one does not know what they cover count as one above the other. */
function isOver({ rooms: above }: Pick<FloorOf, 'rooms'>, { rooms: under }: Pick<FloorOf, 'rooms'>): boolean {
  if (above.size === 0 || under.size === 0) return true
  const isIn = (rooms: Iterable<Polygon>, at: Point) => [...rooms].some((room) => contains(room, at))
  const shared = where([...above.values(), ...under.values()], (at) => isIn(above.values(), at) && isIn(under.values(), at))
  return shared.reduce((total, polygon) => total + area(polygon), 0) > LEAST
}

/** The lowest and the highest height of some volumes. */
function ends(volumes: readonly Pick<Volume, 'positions'>[]): [low: number, high: number] {
  let [low, high] = [Infinity, -Infinity]
  for (const { positions } of volumes) {
    for (let i = 2; i < positions.length; i += 3) [low, high] = [Math.min(low, positions[i]!), Math.max(high, positions[i]!)]
  }
  return [low, high]
}

/** The storey that is over some places of another one: its level, or what the whole storey has above it. */
export function ceilingOver({ storeys }: Subject, floor: FloorOf, places: readonly Point[]): number | null {
  const over = storeys.find(({ level, rooms }) => level - floor.level > BESIDE && places.some((at) => [...rooms.values()].some((room) => contains(room, at))))
  return over?.level ?? floor.ceiling
}

/** Doors whose sills are this close above each other are on the same ground, and a door further from the ground is not a way in. In metres. */
const SILL = { same: 0.5, most: 1.5 }
/** How far in front of a door the ground is looked at, in metres. */
const BEFORE = 0.6
const CARS = /garage|parking|carport/i

/** The ways in: the doors that are nearest to the ground in front of them, the widest one first, and those of the cars last. */
export function entrancesOf({ project, bays, land }: Subject): Bay[] {
  const doors = bays.filter(({ opening }) => opening.kind === 'door')
    .map((bay) => ({ bay, from: Math.abs(bay.low - land.heightAt([bay.at[0] + bay.out[0] * BEFORE, bay.at[1] + bay.out[1] * BEFORE])) }))
  const nearest = Math.min(...doors.map(({ from }) => from))
  const forCars = ({ room }: Bay) => Number(CARS.test(roomName(project, room) ?? ''))
  return doors.filter(({ from }) => from <= Math.min(nearest + SILL.same, SILL.most)).map(({ bay }) => bay)
    .sort((a, b) => forCars(a) - forCars(b) || Number(!!b.opening.leaf?.double) - Number(!!a.opening.leaf?.double) || b.area - a.area)
}

export const roomName = (project: Project, id: Id | null): string | null => {
  const room = id === null ? undefined : project.elements[id]
  return room?.type === 'room' && room.name ? room.name : null
}
