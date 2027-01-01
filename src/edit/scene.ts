import { flatten } from '../core/path'
import type { Element, Id, Opening, Path, Point, Project, Room, SectionLine, Stair, Wall } from '../core/types'
import { neighbour } from '../core/storeys'
import { find, resolve } from '../core/values'
import { modelOf, sizeOf } from '../library'
import { area, assemblyThickness, type Polygon } from '../plan'
import { union } from '../plan/arrangement'
import { boxOf, type Box } from '../plan/polygon'
import { polygonOf } from '../plan/rings'
import { spacesOf } from '../plan/spaces'
import { joinedWalls, type JoinedWalls } from '../plan/walls'
import { ribbon } from '../shapes/ribbon'
import { JOINED } from './limits'
import { angleOf, cross, dot, gap, minus, nearestOn, ofAngle, plus, times, towards, turned } from './plane'

/** One straight piece of a wall, of a face or of an outline. */
export interface Edge {
  from: Point
  to: Point
  box: Box
  owner: Id
}

/** One side of the path of a wall, from one of its corners to the next. */
export interface Side {
  wall: Wall
  index: number
  from: Point
  to: Point
  direction: Point
}

export interface WallPlace {
  wall: Wall
  /** The path, with short straight parts instead of curves. */
  points: Point[]
  length: number
  /** The faces, to the left of the path. Both are 0 while a thickness is unknown. */
  left: number
  right: number
  isThick: boolean
  edges: Edge[]
}

/** An element, or a section line, as a hand can touch it. */
export interface Placed {
  id: Id
  type: Element['type'] | 'section'
  /** Null for what is only a line or a point. */
  body: Polygon | null
  line: Point[]
  size: number
  box: Box
}

/** One storey of the project, prepared so that nothing is searched in the whole project while the hand moves. */
export interface Scene {
  project: Project
  storey: Id
  placed: Placed[]
  walls: Map<Id, WallPlace>
  /** The paths of the walls. */
  edges: Edge[]
  /** Points that a new line may start from: ends and corners of walls, of railings and of outlines. */
  corners: Array<{ at: Point; owner: Id }>
  openings: Map<Id, Opening[]>
  /** The storey under this one, or null. What is drawn holds on to its walls too, so that the storeys stand on each other. */
  below(): Scene | null
  /** The two directions of the building, from its longest walls. */
  axes: readonly [Point, Point]
  /** The walls of the storey, joined to each other. */
  joined(): JoinedWalls
  /** The outline of each wall whose thickness is known, as it is drawn. */
  outlines(): Map<Id, Polygon>
  /** The faces of the walls, and the edges of the outlines. */
  faces(): Edge[]
  /** The closed place around a point, as a room would take it. */
  spaceAt(use: Room['use'], at: Point): Polygon | null
  /** The external walls of the storey, joined in one or several rings. */
  shell(): Polygon[]
}

const scenes = new WeakMap<Project, Map<Id, Scene>>()

export function sceneOf(project: Project, storey: Id): Scene {
  const known = scenes.get(project) ?? new Map<Id, Scene>()
  scenes.set(project, known)
  const scene = known.get(storey) ?? makeScene(project, storey)
  known.set(storey, scene)
  return scene
}

const once = <T>(make: () => T): (() => T) => {
  let made: { value: T } | undefined
  return () => (made ??= { value: make() }).value
}

function makeScene(project: Project, storey: Id): Scene {
  const elements = Object.values(project.elements).filter((element) => element.storey === storey)
  const walls = new Map<Id, WallPlace>()
  const openings = new Map<Id, Opening[]>()
  for (const element of elements) {
    if (element.type === 'wall') walls.set(element.id, placeOf(project, element))
    if (element.type === 'opening') openings.set(element.wall, [...(openings.get(element.wall) ?? []), element])
  }
  const edges = [...walls.values()].flatMap((place) => place.edges)
  const placed = [
    ...elements.flatMap((element) => shapeOf(project, element, walls) ?? []),
    ...Object.values(project.sections).map(sectionLine),
  ]
  const corners = elements.flatMap((element) => cornersOf(element).map((at) => ({ at, owner: element.id })))
  const joined = once(() => joinedWalls(project, storey))
  const outlines = once(() => {
    const { walls, outlines } = joined()
    return new Map(walls.map(({ id }, i) => [id, outlines[i]!]))
  })
  const spaces = once(() => spacesOf(project, storey, joined(), [...outlines().values()]))
  const below = once(() => {
    const own = find(project.storeys, storey)
    const under = own && neighbour(project, own, -1)
    return under ? sceneOf(project, under.id) : null
  })
  // The short straight parts that stand for a curve have no direction of their own.
  const straight = [...walls.values()].flatMap((place) => (place.wall.path.bulges ? [] : place.edges))
  const plates = placed.filter(({ type }) => type === 'slab' || type === 'roof' || type === 'lift' || type === 'footing' || type === 'pillar')
  return {
    project, storey, placed, walls, edges, corners, openings, below, joined, outlines,
    axes: straight.length > 0 ? axesOf(straight) : (below()?.axes ?? axesOf([])),
    spaceAt: (use, at) => spaces()(use, at)?.boundary ?? null,
    shell: once(() => union([...outlines()].flatMap(([id, outline]) => (walls.get(id)?.wall.external ? [outline] : [])))),
    faces: once(() => [
      ...[...outlines()].flatMap(([id, outline]) => sidesOf(outline, id)),
      ...plates.flatMap(({ id, body }) => (body ? sidesOf(body, id) : [])),
    ]),
  }
}

export const edgeOf = (from: Point, to: Point, owner: Id): Edge => ({ from, to, owner, box: boxOf([from, to]) })

const chain = (points: readonly Point[], owner: Id): Edge[] => points.slice(1).map((to, i) => edgeOf(points[i]!, to, owner))

export const sidesOf = ({ outer, holes }: Polygon, owner: Id): Edge[] =>
  [outer, ...holes].flatMap((ring) => chain([...ring, ring[0]!], owner))

export const sidesOfWall = (wall: Wall): Side[] =>
  wall.path.points.slice(1).map((to, index) => {
    const from = wall.path.points[index]!
    return { wall, index, from, to, direction: towards(from, to) }
  })

export function placeOf(project: Project, wall: Wall): WallPlace {
  const points = flatten(wall.path, false)
  const thickness = assemblyThickness(project, wall.assembly)
  const left = thickness === undefined || wall.line === 'left' ? 0 : wall.line === 'right' ? thickness : thickness / 2
  const edges = chain(points, wall.id)
  return {
    wall, points, edges, left, right: left - (thickness ?? 0), isThick: thickness !== undefined,
    length: edges.reduce((sum, { from, to }) => sum + gap(from, to), 0),
  }
}

/** The band of a wall between two distances along its path, not cut at its ends. */
export const bandOf = ({ wall, left, right, isThick }: WallPlace, from: number, to: number): Polygon | null =>
  isThick ? ribbon(wall.path, from, to, left, right) : null

/** Points of an element that a line may hold on to. */
function cornersOf(element: Element): readonly Point[] {
  switch (element.type) {
    case 'wall': case 'railing': case 'limit': case 'stair': return element.path.points
    case 'slab': case 'roof': return [element.outline, ...element.holes].flatMap(({ points }) => points)
    case 'lift': case 'pillar': case 'footing': return element.outline.points
    default: return []
  }
}

function shapeOf(project: Project, element: Element, walls: Map<Id, WallPlace>): Placed | null {
  const { id, type } = element
  const place = (line: Point[], body: Polygon | null = null): Placed =>
    ({ id, type, body, line, size: body ? area(body) : 0, box: boxOf(body ? body.outer : line) })
  switch (element.type) {
    case 'wall': {
      const wall = walls.get(id)!
      return place(wall.points, bandOf(wall, 0, wall.length))
    }
    case 'opening': {
      const wall = walls.get(element.wall)
      const [at, width] = [resolve(project, element.position), resolve(project, element.width)]
      if (!wall || at === undefined) return null
      if (width === undefined) return place(acrossOf(wall, at))
      const line = [pointOn(wall, at).at, pointOn(wall, at + width).at]
      return place(line, bandOf(wall, at, at + width))
    }
    case 'slab': case 'roof': return place([], polygonOf(element.outline, element.holes))
    case 'footing': return place([], polygonOf(element.outline, element.holes))
    case 'pillar': case 'lift': return place([], polygonOf(element.outline))
    case 'railing': case 'limit': return place(flatten(element.path, false))
    case 'stair': return place(flatten(element.path, false), stairBand(element.path, halfWidth(project, element)))
    case 'room': return place([element.at])
    case 'item': return place([], { outer: footprint(element), holes: [] })
  }
}

/** From the centre line of a stair to its side. Undefined while its width is a question. */
export function halfWidth(project: Project, stair: Pick<Stair, 'width'> | null): number | undefined {
  const width = stair ? resolve(project, stair.width) : undefined
  return width === undefined ? undefined : width / 2
}

const stairBand = (path: Path, half: number | undefined): Polygon | null =>
  half === undefined ? null : ribbon(path, 0, Infinity, half, -half)

const sectionLine = ({ id, from, to }: SectionLine): Placed =>
  ({ id, type: 'section', body: null, line: [from, to], size: 0, box: boxOf([from, to]) })

/** The place on the floor that an item takes. A small one when the library does not know it. */
export function footprint({ model, variant, at, rotation, scale = [1, 1, 1] }: Extract<Element, { type: 'item' }>): Point[] {
  const found = modelOf(model)
  const [width, depth] = found ? sizeOf(found, variant) : [0.5, 0.5]
  const [w, d] = [(width * scale[0]) / 2, (depth * scale[1]) / 2]
  return ([[-w, -d], [w, -d], [w, d], [-w, d]] as Point[]).map((corner) => turned(plus(at, corner), at, rotation))
}

/** The place at a distance along a wall, and its direction there. Beyond an end, the line goes on. */
export function pointOn({ edges }: WallPlace, distance: number): { at: Point; direction: Point } {
  let rest = distance
  for (const [i, { from, to }] of edges.entries()) {
    const length = gap(from, to)
    if (rest > length && i < edges.length - 1) {
      rest -= length
      continue
    }
    const direction: Point = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
    return { at: plus(from, times(direction, rest)), direction }
  }
  return { at: [0, 0], direction: [1, 0] }
}

/** The line across a wall at a distance along it, from its left face to its right one. */
export function acrossOf(place: WallPlace, distance: number): [Point, Point] {
  const { at, direction: [x, y] } = pointOn(place, distance)
  return [place.left, place.right].map((offset): Point => [at[0] - y * offset, at[1] + x * offset]) as [Point, Point]
}

/** Whether a point is on a side of a wall: on its line, in its thickness or at one of its faces. The plan joins the walls that end there. */
export function isAgainst({ left, right }: WallPlace, { from, to }: { from: Point; to: Point }, at: Point): boolean {
  const { gap: distance } = nearestOn(at, from, to)
  const aside = cross(towards(from, to), minus(at, from))
  return distance <= JOINED || (Math.abs(Math.abs(aside) - distance) < 1e-9 && aside <= left + JOINED && aside >= right - JOINED)
}

/** The direction in which most of the walls run, and the one square to it. The sheet itself when there is no wall. */
function axesOf(edges: readonly Edge[]): readonly [Point, Point] {
  const lengths = new Map<number, number>()
  for (const { from, to } of edges) {
    const angle = angleOf([to[0] - from[0], to[1] - from[1]])
    const turn = Math.round((((angle % 90) + 90) % 90) * 100) / 100 % 90
    lengths.set(turn, (lengths.get(turn) ?? 0) + gap(from, to))
  }
  const [best = 0] = [...lengths].sort((a, b) => b[1] - a[1])[0] ?? []
  const main = ofAngle(best > 45 ? best - 90 : best)
  return [main, [-main[1], main[0]]]
}

export const isNear = ({ minX, minY, maxX, maxY }: Box, [x, y]: Point, reach: number): boolean =>
  x >= minX - reach && x <= maxX + reach && y >= minY - reach && y <= maxY + reach

/** How far a point is along the path of a wall, and to its left. */
export function placeAlong({ edges }: WallPlace, at: Point): { along: number; aside: number; gap: number } {
  let [start, best] = [0, { along: 0, aside: 0, gap: Infinity }]
  for (const { from, to } of edges) {
    const length = gap(from, to)
    const direction: Point = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
    const way: Point = [at[0] - from[0], at[1] - from[1]]
    const along = Math.min(length, Math.max(0, dot(way, direction)))
    const aside = direction[0] * way[1] - direction[1] * way[0]
    const distance = Math.hypot(way[0] - direction[0] * along, way[1] - direction[1] * along)
    if (distance < best.gap) best = { along: start + along, aside, gap: distance }
    start += length
  }
  return best
}

/** Whether a point is in the thickness of a wall. */
export function isInside(place: WallPlace, at: Point): boolean {
  const { aside, gap: distance } = placeAlong(place, at)
  return Math.abs(Math.abs(aside) - distance) < 1e-9 && aside < place.left && aside > place.right
}
