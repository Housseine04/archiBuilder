import type { Id, Item, Opening, Point, Project, Room } from '../../core/types'
import { find, heightOf, resolve } from '../../core/values'
import { modelOf } from '../../library'
import { flatten, storeyPlan, type Polygon, type WallShape } from '../../plan'
import { area, contains, tidy } from '../../plan/polygon'
import { polygonOf } from '../../plan/rooms'
import { ribbon } from '../../shapes/ribbon'
import { angleOf, dot, from, gap, leftOf, middleOf, minus, ofAngle, times, towards } from '../plane'
import { bandOf, footprint, placeOf } from '../scene'
import { GAP, PASSAGE, WINDOW_AIR } from './measures'
import { isOn, rectangle, type Shape } from './shapes'

/** A straight part of what surrounds the room. Seen from the room, `along` goes to the right. */
export interface Side {
  from: Point
  length: number
  along: Point
  /** Towards the room. */
  into: Point
  /** Of an item that stands with its back to this side. */
  rotation: number
  /** Distances from the start: where something opens in it. */
  openings: Array<{ from: number; to: number; isWindow: boolean }>
}

/** Where one comes in: a door, a free opening, a glazed bay, the foot or the top of a stair. */
interface Way {
  at: Point
  into: Point
  width: number
  /** One walks through it all the time. A glazed bay is not one. */
  isDoor: boolean
  /** The floor where one stands just after. */
  step: Shape
  /** What one has in front when coming in. */
  sight: Shape
}

/** A room, as someone who furnishes it looks at it. */
export interface Space {
  floor: Polygon
  area: number
  sides: Side[]
  ways: Way[]
  /** Kept free: in front of the ways, and where doors turn. */
  clear: Shape[]
  /** In front of the windows. Nothing higher than the sill goes there. */
  windows: Array<{ shape: Shape; sill: number; at: Point }>
  /** Stairs, lifts, holes in the floor and railings. */
  voids: Polygon[]
  /** What stands there already, and what it is. */
  solids: Shape[]
  models: ReadonlySet<Id>
  /** The direction of the room, in degrees. */
  rotation: number
  /** Whether a place belongs to this room, and not to another one that is open to it. */
  isOwn(at: Point): boolean
  /** Between an item and what it stands against. */
  gap: number
}

/** In metres: how far the face of an opening may be from the face of the room. */
const SAME_FACE = 0.01

/** Null when the room is not closed, or when a thickness around it is not known. */
export function spaceOf(project: Project, room: Room): Space | null {
  // Furniture stands against the finished faces, wherever the areas are measured.
  const { walls, rooms } = storeyPlan({ ...project, settings: { ...project.settings, areaRule: 'finished-faces' } }, room.storey)
  const floor = rooms.find(({ id }) => id === room.id)?.boundary
  if (!floor) return null

  const elements = Object.values(project.elements)
  const sides = [floor.outer, ...floor.holes].flatMap((ring) => sidesOf(tidy(ring)))
  const space: Space = {
    floor, sides, area: area(floor), ways: [], clear: [], windows: [], solids: [], models: new Set(),
    voids: voidsOf(project, room.storey), rotation: rotationOf(sides), gap: room.use === 'terrace' ? GAP.outside : GAP.wall,
    isOwn: (at) => elements.every((other) => other.type !== 'room' || other.storey !== room.storey || other.id === room.id
      || !contains(floor, other.at) || Math.hypot(at[0] - room.at[0], at[1] - room.at[1]) <= Math.hypot(at[0] - other.at[0], at[1] - other.at[1])),
  }
  for (const [id, wall] of walls) for (const { opening, band, sill } of openingsIn(project, id, wall)) addOpening(space, project, opening, band, sill)
  addStairs(space, project, room.storey)

  const items = elements.filter((element): element is Item => element.type === 'item' && element.storey === room.storey && isOn(floor, footprint(element)))
  return {
    ...space,
    clear: [...space.clear, ...items.flatMap(aroundUsed)],
    solids: items.filter(({ model }) => model !== 'rug').map(footprint),
    // A low table is not one to eat at.
    models: new Set(items.filter(({ model }) => modelOf(model)).map(({ model, variant }) => (model === 'table-rect' && variant?.startsWith('low') ? 'low-table' : model))),
  }
}

/** What one uses while standing in front of it. */
const USED_IN_FRONT: ReadonlySet<Id> = new Set(['bathtub', 'fridge', 'kitchen-run', 'shelf', 'shower', 'sink', 'wardrobe', 'wc'])

/** What stands there already is used as well: one stands in front of it, or pulls the chair back. */
function aroundUsed(item: Item): Shape[] {
  const isPulled = item.model === 'chair'
  if (!isPulled && !USED_IN_FRONT.has(item.model)) return []
  const [a, b, c, d] = footprint(item) as [Point, Point, Point, Point]
  const [start, end, away] = isPulled ? [c, d, towards(b, c)] : [a, b, towards(c, b)]
  return [rectangle(from(middleOf(start, end), away, PASSAGE.least / 2), gap(start, end), PASSAGE.least, item.rotation)]
}

/** The room is to the left of every ring, so the sides are turned around. */
const sidesOf = (ring: readonly Point[]): Side[] => ring.map((to, i) => {
  const start = ring[(i + 1) % ring.length]!
  const along = towards(start, to)
  const into = times(leftOf(along), -1)
  return { from: start, length: Math.hypot(to[0] - start[0], to[1] - start[1]), along, into, rotation: angleOf(along), openings: [] }
})

/** The direction in which most of the room runs. */
function rotationOf(sides: readonly Side[]): number {
  const lengths = new Map<number, number>()
  for (const { rotation, length } of sides) {
    const turn = Math.round(((rotation % 90) + 90) % 90 * 100) / 100 % 90
    lengths.set(turn, (lengths.get(turn) ?? 0) + length)
  }
  return [...lengths].reduce((best, one) => (one[1] > best[1] ? one : best))[0]
}

interface Placed {
  opening: Opening
  /** Through the wall. */
  band: Polygon
  sill: number | undefined
}

/** The openings of a wall. One whose width is not known may reach the end of the wall, and one without a place may be anywhere. */
function openingsIn(project: Project, wallId: Id, shape: WallShape): Placed[] {
  const wall = find(project.elements, wallId)
  if (wall?.type !== 'wall' || !shape.ok) return []
  const known = new Map([...shape.openings, ...shape.incomplete].map((one) => [one.id, one.polygon]))
  const sills = new Map(shape.openings.map(({ id, sill }) => [id, sill]))
  return Object.values(project.elements).flatMap((opening): Placed[] => {
    if (opening.type !== 'opening' || opening.wall !== wallId) return []
    const place = placeOf(project, wall)
    const band = known.get(opening.id) ?? bandOf(place, Math.max(0, resolve(project, opening.position) ?? 0), place.length)
    return band ? [{ opening, band, sill: sills.get(opening.id) ?? resolve(project, opening.sill) }] : []
  })
}

/** Below this sill one walks through a window. In metres. */
const STEP_OVER = 0.3

function addOpening(space: Space, project: Project, opening: Opening, { outer }: Polygon, sill: number | undefined): void {
  const isWindow = opening.kind === 'window' ? sill === undefined || sill >= STEP_OVER : sill !== undefined && sill >= STEP_OVER
  for (const side of space.sides) {
    const reach = facing(side, outer)
    if (!reach) continue
    const [start, end] = reach
    const width = end - start
    side.openings.push({ from: start, to: end, isWindow: isWindow || opening.kind === 'glazed' })
    const at = from(side.from, side.along, (start + end) / 2)
    const strip = (depth: number) => rectangle(from(at, side.into, depth / 2), width, depth, side.rotation)
    if (isWindow) {
      // A sill that is not known may be at the floor.
      space.windows.push({ shape: strip(WINDOW_AIR), sill: sill ?? 0, at })
      continue
    }
    if (opening.kind === 'glazed' || opening.kind === 'window') space.windows.push({ shape: strip(WINDOW_AIR), sill: 0, at })
    space.ways.push({ at, into: side.into, width, isDoor: opening.kind === 'door' || opening.kind === 'void', step: strip(PASSAGE.step), sight: strip(PASSAGE.sight) })
    space.clear.push(strip(PASSAGE.wide), ...leavesOf(project, opening, side, start, end))
  }
}

/** Where a side and a band through a wall have the same face, in distances along the side. */
function facing(side: Side, ring: readonly Point[]): [from: number, to: number] | null {
  let found: [number, number] | null = null
  for (const [i, a] of ring.entries()) {
    const places = [a, ring[(i + 1) % ring.length]!].map((at) => minus(at, side.from))
    if (places.some((way) => Math.abs(dot(way, side.into)) > SAME_FACE)) continue
    const [p, q] = places.map((way) => dot(way, side.along)) as [number, number]
    const [start, end] = [Math.max(0, Math.min(p, q)), Math.min(side.length, Math.max(p, q))]
    if (end - start > 0.05) found = [Math.min(start, found?.[0] ?? start), Math.max(end, found?.[1] ?? end)]
  }
  return found
}

/** The floor that the leaves of a door sweep, when it opens into the room. */
function leavesOf(project: Project, { leaf, wall: wallId, kind, width }: Opening, side: Side, start: number, end: number): Shape[] {
  const wall = find(project.elements, wallId)
  if (kind !== 'door' || !leaf || wall?.type !== 'wall') return []
  const middleAt = from(side.from, side.along, (start + end) / 2)
  const nearest = placeOf(project, wall).edges.map((edge) => ({ way: towards(edge.from, edge.to), gap: Math.hypot(...minus(middleOf(edge.from, edge.to), middleAt)) }))
    .filter(({ way }) => Math.abs(dot(way, side.into)) < 0.1).sort((a, b) => a.gap - b.gap)[0]
  if (!nearest) return []
  const isSame = dot(nearest.way, side.along) > 0
  const opensLeft = dot(leftOf(nearest.way), side.into) > 0
  if (opensLeft !== (leaf.side === 'left')) return []
  // Somewhere along a wall when its width or its place is not known, and in several parts along a curved one.
  if (Math.abs((resolve(project, width) ?? 0) - end + start) > 0.05) return [rectangle(from(middleAt, side.into, PASSAGE.hall / 2), end - start, PASSAGE.hall, side.rotation)]
  const sweep = (hinge: number, towardsEnd: boolean, radius: number): Shape => {
    const [at, closed] = [from(side.from, side.along, hinge), towardsEnd ? 0 : 180]
    // A little more than the quarter of a circle, so that its straight sides stay outside of it.
    const arc = [0, 30, 60, 90].map((angle) => from(at, ofAngle(side.rotation + (towardsEnd ? closed - angle : closed + angle)), radius * 1.02))
    return towardsEnd ? [at, ...arc.reverse()] : [at, ...arc]
  }
  if (leaf.double) return [sweep(start, true, (end - start) / 2), sweep(end, false, (end - start) / 2)]
  return [(leaf.hinge === 'start') === isSame ? sweep(start, true, end - start) : sweep(end, false, end - start)]
}

/** While its width is not known, a stair is given this much on each side of its line, to walk around it. */
const AROUND_LINE = PASSAGE.least

const one = (polygon: Polygon | null): Polygon[] => (polygon ? [polygon] : [])

function voidsOf(project: Project, storey: Id): Polygon[] {
  const floor = heightOf(project, { level: find(project.storeys, storey)!.level })
  return Object.values(project.elements).flatMap((element): Polygon[] => {
    const isHere = element.storey === storey
    switch (element.type) {
      case 'stair': {
        if (!isHere && !isArriving(project, element.to, storey)) return []
        const half = (resolve(project, element.width) ?? 2 * AROUND_LINE) / 2
        return one(ribbon(element.path, 0, Infinity, half, -half))
      }
      case 'slab': return isHere ? element.holes.flatMap((hole) => polygonOf(hole) ?? []) : []
      case 'lift': {
        const [base, top] = [heightOf(project, element.base), heightOf(project, element.top)]
        const passes = floor === undefined || base === undefined || top === undefined || (base <= floor && top > floor)
        return isHere || passes ? one(polygonOf(element.outline)) : []
      }
      case 'railing': return isHere ? one(ribbon(element.path, 0, Infinity, GAP.wall, -GAP.wall)) : []
      default: return []
    }
  })
}

function isArriving(project: Project, to: { level: Id }, storey: Id): boolean {
  const level = find(project.storeys, storey)!.level
  const [floor, end] = [heightOf(project, { level }), heightOf(project, to)]
  return to.level === level || (floor !== undefined && end !== undefined && Math.abs(floor - end) < SAME_FACE)
}

/** One has to be able to take the stairs, from below and from above. */
function addStairs(space: Space, project: Project, storey: Id): void {
  for (const element of Object.values(project.elements)) {
    if (element.type !== 'stair') continue
    const width = resolve(project, element.width) ?? 2 * AROUND_LINE
    const points = flatten(element.path, false)
    const ends = [
      ...(element.storey === storey ? [[points[0]!, points[1]!] as const] : []),
      ...(element.storey !== storey && isArriving(project, element.to, storey) ? [[points.at(-1)!, points.at(-2)!] as const] : []),
    ]
    for (const [at, before] of ends) {
      const into = towards(before, at)
      const strip = (depth: number) => rectangle(from(at, into, depth / 2), width, depth, angleOf(into) + 90)
      const step = strip(PASSAGE.step)
      if (!isOn(space.floor, step)) continue
      space.ways.push({ at, into, width, isDoor: true, step, sight: strip(PASSAGE.sight) })
      space.clear.push(step)
    }
  }
}
