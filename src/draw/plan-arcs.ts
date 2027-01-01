import { segmentsOf, type Segment } from '../core/path'
import type { Point, Project } from '../core/types'
import type { Polygon } from '../plan'
import { contains } from '../plan/polygon'
import { stationsOf, type Station } from '../shapes/ribbon'
import { outdoorSides } from '../shapes/storeys'
import type { Arc } from './arc-sizes'
import { facesOf, type PlanOpening } from './plan-openings'
import type { PlanWall } from './plan-walls'

/** In metres: how far beyond a face a point is looked at, and how close two places are the same. */
const BEYOND = 0.05
const NEAR = 0.002

interface Face {
  /** To the left of the line of the wall. */
  offset: number
  /** Length 1, away from the wall. */
  out: Point
}

/** The faces of a wall that are outdoors at a place of its line. */
export function outerFaces(project: Project, wall: PlanWall, { at: [x, y], left: [nx, ny] }: Pick<Station, 'at' | 'left'>, rooms: readonly Polygon[]): Face[] {
  const { left, right } = facesOf(wall)
  const isInside = (offset: number) => rooms.some((room) => contains(room, [x + nx * offset, y + ny * offset]))
  const [isLeftInside, isRightInside] = [isInside(left + BEYOND), isInside(right - BEYOND)]
  // Before the rooms are closed, the walls around the storey tell which face is outside.
  const outdoors = isLeftInside || isRightInside ? undefined : outdoorSides(project, wall.wall.storey).get(wall.wall.id)
  const isOutside = outdoors && (outdoors.left || outdoors.right) ? outdoors : { left: !isLeftInside, right: !isRightInside }
  return [
    ...(isOutside.left ? [{ offset: left, out: [nx, ny] } satisfies Face] : []),
    ...(isOutside.right ? [{ offset: right, out: [-nx, -ny] } satisfies Face] : []),
  ]
}

/** The curved stretches of the external walls, with their openings. */
export function arcsOf(project: Project, walls: readonly PlanWall[], openings: readonly PlanOpening[], rooms: readonly Polygon[]): Arc[] {
  const arcs = walls.flatMap((wall) => arcsIn(project, wall, openings.filter((opening) => opening.wall === wall), rooms))
  const isSame = (a: Arc, b: Arc) => Math.hypot(a.centre[0] - b.centre[0], a.centre[1] - b.centre[1]) < NEAR && Math.abs(a.radius - b.radius) < NEAR && a.line === b.line
  return arcs.map((arc, i) => ({ ...arc, isSaid: arcs.slice(0, i).some((other) => isSame(arc, other)) }))
}

/** Those of one wall, seen from outside. When both faces are, from the one that swells. */
function arcsIn(project: Project, wall: PlanWall, openings: readonly PlanOpening[], rooms: readonly Polygon[]): Arc[] {
  const { path, line } = wall.wall
  let start = 0
  return segmentsOf(path, false).flatMap(({ length, arc }): Arc[] => {
    const first = start
    start += length
    if (!arc) return []
    const turn = arc.sweep > 0 ? 1 : -1
    const [middle] = stationsOf(path, first + length / 2, first + length) as [Station]
    // The left of a line that goes anticlockwise is towards its centre.
    const radiusOf = ({ offset }: Face) => arc.radius - turn * offset
    const [face] = outerFaces(project, wall, middle, rooms).sort((a, b) => radiusOf(b) - radiusOf(a))
    if (!face) return []
    const isLeft = face.out[0] * middle.left[0] + face.out[1] * middle.left[1] > 0
    /** A splayed jamb is further along on the face than on the line. */
    const onFace = (at: number, lean: number) => at - first + arc.radius * Math.atan(face.offset * lean / radiusOf(face))
    return [{
      centre: arc.centre, radius: arc.radius, start: arc.start, turn, length, face: radiusOf(face), out: isLeft === (turn > 0) ? -1 : 1,
      jambs: openings.flatMap(({ from, to, lean }) => [onFace(from, lean[0]), onFace(to, lean[1])]).filter((at) => at > NEAR && at < length - NEAR),
      line: line === 'centre' ? 'axe' : (line === 'left') === isLeft ? 'ext.' : 'int.', isSaid: false,
    }]
  })
}

/** The points of its outside face that are the furthest to the left, right, top and bottom, when it has them: no drawn point falls exactly there. */
export function furthestOf({ centre: [x, y], face, start, turn, length, radius }: Arc): Point[] {
  return [0, 1, 2, 3].flatMap((quarter): Point[] => {
    const angle = (quarter * Math.PI) / 2
    const turned = (((angle - start) * turn) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)
    return turned * radius <= length ? [[x + face * Math.cos(angle), y + face * Math.sin(angle)]] : []
  })
}

/** Whether two sides of an outline that meet at a point follow the same curve. */
export type OnCurve = (before: Point, at: Point, after: Point) => boolean

export function sameCurve(walls: readonly PlanWall[]): OnCurve {
  const arcs = walls.flatMap((one) => {
    const { left, right } = facesOf(one)
    const reach = Math.max(Math.abs(left), Math.abs(right))
    const all = segmentsOf(one.wall.path, false)
    /** How far the faces go past the end of a part, up to those of the next part. Unknown at the ends of the wall. */
    const past = (i: number) => {
      const [part, next] = [all[i], all[i + 1]]
      return part && next && reach * Math.tan(angleBetween(headingOf(part, 1), headingOf(next, 0)) / 2)
    }
    return all.flatMap(({ arc, length }, i) => (arc ? [{ ...arc, length, reach, outline: one.shape.outline, pasts: [past(i - 1), past(i)] }] : []))
  })
  return (before, at, after) => arcs.some(({ centre: [cx, cy], radius, start, sweep, length, reach, outline, pasts }) => {
    const away = ([x, y]: Point) => Math.hypot(x - cx, y - cy)
    if (Math.abs(away(at) - radius) >= reach + NEAR) return false
    const turned = ((Math.atan2(at[1] - cy, at[0] - cx) - start) * Math.sign(sweep)) % (2 * Math.PI)
    const along = (turned < 0 ? turned + 2 * Math.PI : turned) * radius
    if (along > NEAR && along < length - NEAR) return true
    const further = (point: Point) => Math.abs(away(point) - away(at))
    // Two walls on one circle.
    if (further(before) < NEAR && further(after) < NEAR) return true
    // Past the ends of a curve, the faces go straight on up to those that they meet. They are still the same faces there.
    const isStart = along <= NEAR || along > 2 * Math.PI * radius - NEAR
    if (!isStart && Math.abs(along - length) > NEAR) return false
    const past = pasts[isStart ? 0 : 1]
    if (past !== undefined) {
      const beyond = further(before) > further(after) ? before : after
      return Math.hypot(beyond[0] - at[0], beyond[1] - at[1]) < past + NEAR
    }
    const isOwn = (to: Point) => {
      const middle: Point = [(at[0] + to[0]) / 2, (at[1] + to[1]) / 2]
      return contains(outline, middle, NEAR) && !contains(outline, middle, -NEAR)
    }
    return isOwn(before) && isOwn(after)
  })
}

/** The direction of a part of a path at its start (0) or at its end (1), in radians. */
const headingOf = ({ from, to, arc }: Segment, t: 0 | 1): number =>
  arc ? arc.start + arc.sweep * t + (Math.sign(arc.sweep) * Math.PI) / 2 : Math.atan2(to[1] - from[1], to[0] - from[0])

const angleBetween = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)))
