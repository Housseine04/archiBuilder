import { flatten } from '../core/path'
import type { Id, Point, Project, Wall } from '../core/types'
import { heightOf } from '../core/values'
import { pathLength, pointAt } from '../plan'
import { contains } from '../plan/polygon'
import { elementsOf } from '../plan/walls'
import { heightAt } from '../roofs'
import { roofsOver } from '../shapes/roofs'
import { outdoorSides, placedWalls } from '../shapes/storeys'
import type { Place } from './eye'
import type { Land } from './land'
import type { Bay, FloorOf, Side } from './subject'

/** Whether a place is in a closed room, whatever its storey. */
type Closed = (place: Place) => boolean

export function closedRooms(project: Project, storeys: readonly FloorOf[]): Closed {
  const spaces = storeys.map(({ level, ceiling, rooms }) => ({
    level, ceiling: ceiling ?? Infinity,
    rooms: [...rooms].flatMap(([id, boundary]) => {
      const room = project.elements[id]
      return room?.type === 'room' && room.use !== 'terrace' ? [boundary] : []
    }),
  }))
  return ([x, y, z]) => spaces.some(({ level, ceiling, rooms }) => z >= level && z < ceiling && rooms.some((room) => contains(room, [x, y])))
}

/** Places along a wall where both its sides are looked at, and how far from its faces in metres. */
const BESIDE = [0.1, 0.5, 0.9]
const ASIDE = 0.05
/** How far above a floor one looks at what is beside a wall, in metres. */
const LOOKED = { own: 0.05, other: 1 }

/** Places just outside both faces of a wall. */
function besideWall({ path }: Wall, offsets: readonly number[]): { left: Point[]; right: Point[] } {
  const length = pathLength(path)
  const places = (aside: number) => BESIDE.map((t): Point => {
    const { at: [x, y], direction: [dx, dy] } = pointAt(path, length * t)
    return [x - dy * aside, y + dx * aside]
  })
  return { left: places(offsets[0]! + ASIDE), right: places(offsets.at(-1)! - ASIDE) }
}

/** The side of each outer wall of a storey that looks out. The walls of one part of a split level close nothing by themselves: its rooms say it. */
function outerSides(project: Project, { storey, level }: FloorOf, isClosed: Closed): Map<Id, 'left' | 'right'> {
  const placed = placedWalls(project, storey.id)
  return new Map([...outdoorSides(project, storey.id)].flatMap(([id, { left, right }]): [Id, 'left' | 'right'][] => {
    if (left !== right) return [[id, left ? 'left' : 'right']]
    const [wall, own] = [project.elements[id], placed.get(id)]
    if (!left || !own?.shape.ok || wall?.type !== 'wall') return []
    const beside = besideWall(wall, own.offsets)
    const [inLeft, inRight] = [beside.left, beside.right].map((places) => places.filter(([x, y]) => isClosed([x, y, level + LOOKED.own])).length * 2 > places.length)
    return inLeft === inRight ? [] : [[id, inLeft ? 'right' : 'left']]
  }))
}

/** Walls between two rooms, what is in them, and stairs in a closed room. Glass is drawn dark, so nobody sees them from outside. */
export function indoors(project: Project, storeys: readonly FloorOf[], isClosed: Closed): Set<Id> {
  const within = new Set<Id>()
  for (const { storey, level } of storeys) {
    for (const [id, { shape, offsets }] of placedWalls(project, storey.id)) {
      const wall = project.elements[id]
      if (!shape.ok || wall?.type !== 'wall') continue
      const [base, top] = [heightOf(project, wall.base), heightOf(project, wall.top)]
      const beside = Object.values(besideWall(wall, offsets)).flat()
      const through = storeys.map((one) => one.level + LOOKED.other).filter((z) => base !== undefined && top !== undefined && z > level + LOOKED.other && z > base && z < top)
      if ([level + LOOKED.own, ...through].every((z) => beside.every(([x, y]) => isClosed([x, y, z])))) within.add(id)
    }
    for (const { id, wall } of elementsOf(project, storey.id, 'opening')) if (within.has(wall)) within.add(id)
    for (const { id, path } of elementsOf(project, storey.id, 'stair')) if (path.points.every(([x, y]) => isClosed([x, y, level + LOOKED.own]))) within.add(id)
  }
  return within
}

/** How far behind an opening one is surely in the room, and how far in front of it one is outside. In metres. */
const INSIDE = 0.5
const OUTSIDE = 0.1

export function baysOf(project: Project, floor: FloorOf, isClosed: Closed): Bay[] {
  const { storey, rooms } = floor
  const [placed, outdoors] = [placedWalls(project, storey.id), outerSides(project, floor, isClosed)]
  return elementsOf(project, storey.id, 'wall').flatMap((wall) => {
    const [own, side, base] = [placed.get(wall.id), outdoors.get(wall.id), heightOf(project, wall.base)]
    if (!own?.shape.ok || !side || base === undefined) return []
    const face = side === 'left' ? own.offsets[0]! : own.offsets.at(-1)!
    return own.shape.openings.flatMap(({ id, from, to, sill, head, polygon }): Bay[] => {
      const opening = project.elements[id]
      if (opening?.type !== 'opening' || opening.kind === 'void') return []
      const { at: [x, y], direction: [dx, dy] } = pointAt(wall.path, (from + to) / 2)
      const out: Point = side === 'left' ? [-dy, dx] : [dy, -dx]
      const at: Place = [x - dy * face, y + dx * face, base + (sill + head) / 2]
      if (isClosed([at[0] + out[0] * OUTSIDE, at[1] + out[1] * OUTSIDE, at[2]])) return []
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
/** A wall is looked at in this many places, along it and from its foot to its top. */
const PARTS = { along: 10, up: 4 }

/** What one sees of the outer walls: above the ground, under the roof, and not where another part of the building stands against them. */
export function sidesOf(project: Project, storeys: readonly FloorOf[], bays: readonly Bay[], land: Land, isClosed: Closed): Side[] {
  const sides: Side[] = []
  const sideOf = (out: Point) => {
    const found = sides.find((side) => side.out[0] * out[0] + side.out[1] * out[1] > SAME_SIDE)
    if (found) return found
    const made: Side = { out, area: 0, glazed: 0 }
    sides.push(made)
    return made
  }
  const roofs = roofsOver(project)
  for (const floor of storeys) {
    const [placed, outdoors] = [placedWalls(project, floor.storey.id), outerSides(project, floor, isClosed)]
    for (const wall of elementsOf(project, floor.storey.id, 'wall')) {
      const [side, base, top] = [outdoors.get(wall.id), heightOf(project, wall.base), heightOf(project, wall.top)]
      if (!side || base === undefined || top === undefined) continue
      const offsets = placed.get(wall.id)?.offsets ?? []
      const face = (side === 'left' ? offsets[0] ?? 0 : -(offsets.at(-1) ?? 0)) + OUTSIDE
      const over = roofs.filter(({ lowest, highest }) => top > lowest && top < highest + OUTSIDE)
      const points = flatten(wall.path, false)
      for (const [i, [bx, by]] of points.slice(1).entries()) {
        const [ax, ay] = points[i]!
        const length = Math.hypot(bx - ax, by - ay)
        const out: Point = side === 'left' ? [(ay - by) / length, (bx - ax) / length] : [(by - ay) / length, (ax - bx) / length]
        for (let k = 0; k < PARTS.along; k++) {
          const t = (k + 0.5) / PARTS.along
          const at: Point = [ax + (bx - ax) * t, ay + (by - ay) * t]
          const before: Point = [at[0] + out[0] * face, at[1] + out[1] * face]
          const low = Math.max(base, Math.min(land.heightAt(before), top))
          const high = Math.max(low, Math.min(top, ...over.map(({ ceiling }) => heightAt(ceiling, at) ?? Infinity)))
          const seen = Array.from({ length: PARTS.up }, (_, n) => low + ((high - low) * (n + 0.5)) / PARTS.up).filter((z) => !isClosed([...before, z]))
          sideOf(out).area += (length / PARTS.along) * (high - low) * (seen.length / PARTS.up)
        }
      }
    }
  }
  for (const { out, area, isGlazed } of bays) if (isGlazed) sideOf(out).glazed += area
  return sides.filter(({ area }) => area > 0)
}
