import type { Item, Point, Wall } from '../../core/types'
import { clean } from '../../core/values'
<<<<<<< ours
import { ANGLE, BACKED, FACING, FAR, FINEST } from '../limits'
import { alongTo, angleOf, cleaned, dot, from as going, gap, leftOf, middleOf, minus, nearest, nearestOn, ofAngle, plus, rounded, times, towards, wholeTurn } from '../plane'
import { footprint, isNear, placeOf, sidesOfWall, type Edge, type Scene } from '../scene'
=======
import { personOf, seatsAround } from '../../library'
import { ANGLE, BACKED, FAR, FINEST, SEATED } from '../limits'
import { angleOf, cleaned, cross, dot, from as going, gap, minus, nearest, nearestOn, ofAngle, plus, rounded, times, towards, wholeTurn } from '../plane'
import { footprint, isNear, type Edge, type Scene } from '../scene'
>>>>>>> theirs
import { onGrid, stepOf } from '../snap'
import type { Touch } from '../types'

/** At this angle from a wall, an item stands square to it, in degrees. */
const SQUARE = 0.5

/** The direction of the face of a wall, and the one that leads away from it. */
const faceOf = ({ from, to }: Edge) => {
  const along = towards(from, to)
  return { along, away: [along[1], -along[0]] as Point }
}

/** The rotation of an item whose back is against a face. */
const turnAgainst = (edge: Edge) => angleOf(times(faceOf(edge).away, -1)) - 90

/** How far an item reaches from its centre in a direction. */
function reachOf(item: Item, direction: Point): number {
  return Math.max(...footprint(item).map((corner) => dot(minus(corner, item.at), direction)))
}

const wallFaces = (scene: Scene): Edge[] => scene.faces().filter(({ owner }) => scene.outlines().has(owner))

/** How an item is turned compared with the wall that it stands against, or null when it stands alone. */
export function leaningOf(scene: Scene, item: Item): number | null {
  const edge = wallFaces(scene).find((one) => {
    if (!isNear(one.box, item.at, FAR)) return false
    const { away } = faceOf(one)
    const { gap: distance } = nearestOn(item.at, one.from, one.to)
    const isSquare = Math.abs((((item.rotation - turnAgainst(one)) % 90) + 135) % 90 - 45) <= SQUARE
    return isSquare && dot(minus(item.at, one.from), away) > 0 && Math.abs(distance - reachOf(item, times(away, -1))) <= 2 * FINEST
  })
  return edge ? wholeTurn(item.rotation - turnAgainst(edge)) : null
}

/** Someone on the nearest seat under the hand that is free, or null. */
function seated(scene: Scene, someone: Item, { at, reach }: Touch): Item | null {
  const person = personOf(someone.model)
  if (!person?.sits) return null
  const items = Object.values(scene.project.elements).filter((one): one is Item => one.type === 'item' && one.storey === scene.storey && one.id !== someone.id)
  const others = items.filter(({ model }) => personOf(model)?.sits)
  const place = seatsAround(person, someone.variant, items, at, SEATED + reach).find((one) => others.every((other) => gap(other.at, one.at) > SEATED))
  return place ? { ...someone, at: cleaned(place.at), rotation: wholeTurn(place.rotation) } : null
}

/**
 * An item brought to a place. Near a wall it stops against it: turned with the wall when `leaning` tells how, or as it is
 * when it is square to the wall. Away from the walls it keeps to whole steps. People sit down on seats, and few of them lean on walls.
 */
export function standing(scene: Scene, item: Item, touch: Touch, leaning: number | null): { item: Item; edge: Edge | null } {
  const { at: hand, reach, isFree } = touch
  const loose = { ...item, at: isFree ? cleaned(hand) : onGrid(scene, touch) }
  if (isFree) return { item: loose, edge: null }
  const person = personOf(item.model)
  if (person && !person.isAgainstWall) return { item: seated(scene, item, touch) ?? loose, edge: null }
  const against = (edge: Edge) => {
    const { away } = faceOf(edge)
    const rotation = leaning === null ? item.rotation : wholeTurn(turnAgainst(edge) + leaning)
    const turned = { ...item, at: hand, rotation }
    return { turned, away, half: reachOf(turned, times(away, -1)) }
  }
  const edge = nearest(wallFaces(scene), BACKED + reach, (one) => {
    if (!isNear(one.box, hand, BACKED + reach + FAR)) return Infinity
    const { away } = faceOf(one)
    const distance = dot(minus(hand, one.from), away)
    const on = nearestOn(hand, one.from, one.to)
    // In front of the face, and on its side of the wall.
    if (distance < 0 || Math.abs(on.gap - distance) > FINEST) return Infinity
    const isSquare = leaning !== null || Math.abs((((item.rotation - turnAgainst(one)) % 90) + 135) % 90 - 45) <= SQUARE
    return isSquare ? Math.max(0, distance - against(one).half) : Infinity
  })
  if (!edge) return { item: loose, edge: null }
  const { turned, away, half } = against(edge)
  const { along } = faceOf(edge)
  const left = reachOf(turned, times(along, -1))
  const place = dot(minus(hand, edge.from), along)
  const held = rounded(place - left, stepOf(reach)) + left
  const end = gap(edge.from, edge.to) - reachOf(turned, along)
  // The steps are counted from a corner, and the other corner holds as well.
  const stop = Math.abs(place - end) <= reach ? end : held
  return { item: { ...turned, at: cleaned(plus(going(edge.from, along, stop), times(away, half))) }, edge }
}

/** From one side of an item, or of a wall, straight to a wall. */
interface Clearance {
  /** Towards the wall. */
  direction: Point
  from: Point
  to: Point
  value: number
}

/** The nearest wall along each direction of an item, in front or behind and on its left or right. */
export function clearancesOf(scene: Scene, item: Item): Clearance[] {
  const faces = wallFaces(scene).filter(({ box }) => isNear(box, item.at, FAR))
  const [x, y] = [ofAngle(item.rotation), ofAngle(item.rotation + 90)]
  return [[y, times(y, -1)], [x, times(x, -1)]].flatMap((pair) => {
    const found = pair.flatMap((direction): Clearance[] => {
      const from = going(item.at, direction, reachOf(item, direction))
      const far = Math.min(...faces.map((edge) => distanceAlong(from, direction, edge)))
      return far <= FAR ? [{ direction, from, to: going(from, direction, far), value: clean(far) }] : []
    })
    return nearest(found, FAR, ({ value }) => value) ?? []
  })
}

/** From the middle of a straight wall to the one that it faces, on each side. */
export function spacesBeside(scene: Scene, wall: Wall): Clearance[] {
  const [side, ...others] = sidesOfWall(wall)
  const { left, right } = placeOf(scene.project, wall)
  if (!side || others.length > 0 || wall.path.bulges) return []
  const faces = wallFaces(scene).filter(({ owner }) => owner !== wall.id)
  return ([[leftOf(side.direction), left], [times(leftOf(side.direction), -1), -right]] as const).flatMap(([direction, half]): Clearance[] => {
    const from = going(middleOf(side.from, side.to), direction, half)
    const far = Math.min(...faces.map((edge) => distanceAlong(from, direction, edge)))
    return far <= FACING ? [{ direction, from, to: going(from, direction, far), value: clean(far) }] : []
  })
}

/** How far a ray goes before it meets an edge. Infinity when it does not. */
function distanceAlong(at: Point, direction: Point, { from, to }: Edge): number {
  const along = alongTo(at, direction, from, to)
  return along !== null && along >= -FINEST ? Math.max(0, along) : Infinity
}

/** The rotation of an item whose front is pulled towards a point. */
export function turnTowards(item: Item, { at, isFree }: Touch, axis: number): number {
  const angle = angleOf(minus(at, item.at)) + 90
  return wholeTurn(isFree ? rounded(angle, 0.1) : axis + rounded(angle - axis, ANGLE.step))
}
