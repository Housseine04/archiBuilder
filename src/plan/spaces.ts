import { lazy } from '../core/memo'
import { flatten } from '../core/path'
import type { Id, Path, Point, Project, Room } from '../core/types'
import { RAILING } from '../shapes/display'
import { arrange, edgesOf, type Arrangement, type Line } from './arrangement'
import { outlineOf } from './body'
import { aboveStorey, groundsOf, type Floor, type Ground } from './floors'
import { shapesOf } from './joints'
import { withoutRepeats, type Missing } from './missing'
import { passingOn } from './passing'
import { boxOf, contains, isInBox, type Box, type Polygon } from './polygon'
import { polygonOf } from './rings'
import { topsOf } from './tops'
import { elementsOf, structureOf, type StoreyWalls } from './walls'

/** A closed place of a storey. */
export interface Space {
  boundary: Polygon
  /** What keeps the walls around it from being shaped. */
  missing: Missing[]
  /** What one walks on at a point. */
  floorAt(point: Point): Floor | null
}

interface Solid {
  polygon: Polygon
  /** Around it: on a large storey, most walls are far from the point that is looked at. */
  box: Box
  low: number | undefined
  high: number | undefined
  /** What it is above a height, when it changes there. */
  upper?: { polygon: Polygon; from: number | undefined }
}

/** A line without thickness runs a little past its ends, so that it closes against what it touches. */
const PAST = 0.001
/** A floor or a limit that stops this close to a wall goes up to it. */
const REACH = 0.01
/** A floor edge turns here, in radians: it does not follow a curve. */
const CORNER = 0.2
const NEAR = 1e-6
/** Where along a railing one looks at the floors beside it. */
const ALONG = [0.1, 0.5, 0.9]

/** The owners of the lines that are not always there. The others count from 0. */
const FLOOR = -2
const UNDER = -3

/** Finds the closed place around a point of a storey. `outlines` are those of its walls. */
export function spacesOf(project: Project, storeyId: Id, storey: StoreyWalls, outlines: Polygon[]): (use: Room['use'], at: Point) => Space | null {
  const above = aboveStorey(project, storeyId)
  const { through, beside } = passingOn(project, storeyId)
  const pillars = [...elementsOf(project, storeyId, 'pillar'), ...through.filter((element) => element.type === 'pillar')]
  const columns = pillars.flatMap(({ outline, base, top }): Solid[] => {
    const polygon = polygonOf(outline)
    return polygon ? [{ polygon, box: boxOf(polygon.outer), low: above(base), high: above(top) }] : []
  })
  const tops = topsOf(project, storey)
  const solid = (polygon: Polygon, i: number): Solid => {
    const { id, base, top, upper } = storey.walls[i]!
    const pieces = tops.get(id)?.upper?.pieces
    return { polygon, box: boxOf(polygon.outer), low: above(base), high: above(top), upper: upper && pieces && { polygon: outlineOf(pieces), from: above(upper.from) } }
  }
  const whole = [...outlines.map(solid), ...columns]
  const counted = project.settings.areaRule === 'structure-faces'
    ? [...shapesOf(structureOf(project, storey), storey.joints).map(outlineOf).map(solid), ...columns]
    : whole

  const lines = [
    ...storey.incomplete.map(({ wall }, owner): Line => ({ points: openLine(wall.path, PAST), closed: false, owner })),
    ...elementsOf(project, storeyId, 'limit').map(({ path }): Line => ({ points: openLine(path, REACH), closed: false })),
  ]
  const railings = elementsOf(project, storeyId, 'railing').flatMap(({ path }) => {
    const points = openLine(path, PAST)
    return points.slice(1).map((to, i): Line => ({ points: [points[i]!, to], closed: false }))
  })
  const groundOf = groundsOf(project, storeyId)
  const walled = lazy(() => arrange([...lines, ...whole.flatMap(({ polygon }) => edgesOf(polygon))]))
  const others = lazy(() => beside.flatMap(({ outline }) => polygonOf(outline) ?? []))
  const isIndoors = (point: Point) => others().some((floor) => contains(floor, point)) || walled().faceAt(point) !== null
  const plans = new Map<Ground, Arrangement>()

  return (use, at) => {
    const ground = groundOf({ use, at })
    const { height } = ground
    /** Whether a wall ends under the floor of the room: one walks over it where that floor covers it. */
    const isUnder = ({ low, high }: Solid) => low !== undefined && high !== undefined && height !== undefined && low < high && high <= height + NEAR
    const isCovered = (point: Point) => height !== undefined && ground.at(point)?.height === height
    const onFloor = (solids: Solid[]) => solids.map((one) =>
      one.upper?.from !== undefined && height !== undefined && one.upper.from <= height + NEAR ? { ...one, polygon: one.upper.polygon } : one)
    const faces = onFloor(counted)
    if (faces.some((one) => isInBox(one.box, at) && contains(one.polygon, at) && !(isUnder(one) && isCovered(at)))) return null

    const plan = plans.get(ground) ?? arrange([
      ...lines, ...(use === 'terrace' ? railings.filter((railing) => !isOnEdge(railing, ground)) : []),
      ...faces.flatMap((one) => edgesOf(one.polygon).map((line) => (isUnder(one) ? { ...line, owner: UNDER } : line))),
      ...ground.floors.flatMap(({ polygon }) => floorEdges(polygon)),
    ], isBound({
      ...ground, isCovered, solids: onFloor(whole).filter((one) => !isUnder(one)),
      // Past the edge of its floor, a terrace is open. A room is only when it looks at a void or at a split level: without them, a wall is missing.
      endsAt: use === 'terrace' ? () => true : isIndoors,
    }))
    plans.set(ground, plan)

    const boundary = plan.faceAt(at)
    if (!boundary) return null
    const missing = withoutRepeats(storey.incomplete.flatMap((entry, owner) =>
      plan.midpointsOf(owner).some((point) => contains(boundary, point, NEAR)) ? entry.missing : []))
    return { boundary, missing, floorAt: ground.at }
  }
}

interface Edges extends Ground {
  isCovered(point: Point): boolean
  solids: readonly Solid[]
  /** Whether a room can end at the edge of its floor, with this point past the edge. */
  endsAt(point: Point): boolean
}

/** Tells which pieces of the edges of floors, and of the walls under a floor, end a room. */
function isBound({ at, separates, isCovered, solids, endsAt }: Edges) {
  return ([x, y]: Point, [dx, dy]: Point, owners: readonly number[]): boolean => {
    if (owners.some((owner) => owner !== FLOOR && owner !== UNDER)) return true
    const beside = (along: number): [Point, Point] => [1, -1].map((side): Point =>
      [x + dx * along - dy * side * REACH, y + dy * along + dx * side * REACH]) as [Point, Point]
    if (owners.includes(UNDER) && !beside(0).every(isCovered)) return true
    // What closes the gap between the corner of a floor and a wall is known by the edge that it continues.
    if (!owners.includes(FLOOR)) return false
    const near = solids.filter(({ box }) => isInBox(box, [x, y], 4 * REACH))
    return [0, 3 * REACH, -3 * REACH].some((along) => {
      const sides = beside(along)
      if (near.some(({ polygon }) => sides.some((side) => contains(polygon, side)))) return false
      const [a, b] = sides.map(at) as [Floor | null, Floor | null]
      if (!separates(a, b)) return false
      return (a && b) !== null || endsAt(a ? sides[1] : sides[0])
    })
  }
}

/** Whether a railing stands on the edge of a floor: the terrace ends at that edge, where it is built, and not at the middle of the rail. */
function isOnEdge({ points }: Line, { at, separates }: Ground): boolean {
  const [[x, y], [endX, endY]] = points as [Point, Point]
  const [dx, dy] = [endX - x, endY - y]
  const aside = RAILING.rail.width / Math.hypot(dx, dy)
  return ALONG.every((part) => {
    const [a, b] = [1, -1].map((side) => at([x + dx * part - dy * aside * side, y + dy * part + dx * aside * side])) as [Floor | null, Floor | null]
    return separates(a, b)
  })
}

/** The edges of a floor, a little longer at its corners. */
function floorEdges({ outer, holes }: Polygon): Line[] {
  return [outer, ...holes].flatMap((ring): Line[] => [
    { points: ring, closed: true, owner: FLOOR },
    ...ring.flatMap((at, i): Line[] => {
      const [before, after] = [ring.at(i - 1)!, ring[(i + 1) % ring.length]!]
      const turn = Math.atan2(at[1] - before[1], at[0] - before[0]) - Math.atan2(after[1] - at[1], after[0] - at[0])
      if (Math.abs(Math.sin(turn / 2)) < Math.sin(CORNER / 2)) return []
      return [before, after].map((from): Line => ({ points: [at, beyond(at, from, REACH + PAST)], closed: false, owner: FLOOR }))
    }),
  ])
}

const beyond = ([x, y]: Point, [fromX, fromY]: Point, past: number): Point => {
  const scale = past / Math.hypot(x - fromX, y - fromY)
  return [x + (x - fromX) * scale, y + (y - fromY) * scale]
}

function openLine(path: Path, past: number): Point[] {
  const points = flatten(path, false)
  if (points.length < 2) return points
  return [beyond(points[0]!, points[1]!, past), ...points, beyond(points.at(-1)!, points.at(-2)!, past)]
}
