import type { Id, Point, Wall } from '../core/types'
import { clean } from '../core/values'
import { clearOf, facesOf, type Stretch } from '../plan/faces'
import { FINEST, JOINED } from './limits'
import { alongTo, cleaned, from as going, gap, times, towards } from './plane'
import { bandOf, isInside, placeOf, sidesOf, sidesOfWall, type Scene, type Side, type WallPlace } from './scene'

/** What one sees of a wall. Its path may go on into the thickness of the walls that it meets, where nobody can measure. */

function facesIn(scene: Scene, id: Id): { left: Stretch; right: Stretch } | undefined {
  const { walls, bodies, pieces } = scene.joined()
  const i = walls.findIndex((wall) => wall.id === id)
  return i < 0 ? undefined : facesOf(bodies[i]!, pieces[i]!)
}

/** The corners between which the openings of a wall are measured: inside for a façade, and on the shortest face of another wall. */
export function cornersSeen(scene: Scene, { wall, length }: WallPlace): Stretch {
  const faces = facesIn(scene, wall.id)
  if (!faces) return { from: 0, to: length }
  return wall.external ? faces.left : clearOf(faces)
}

/**
 * How far a line that leaves a point goes on in the thickness of a wall. None for a wall that ends at this point: it makes a
 * corner with the line, and the line goes from corner to corner.
 */
function hiddenFrom(places: readonly WallPlace[], at: Point, direction: Point): number {
  const ahead = going(at, direction, FINEST)
  return places.reduce((most, place) => {
    const isCorner = [place.points[0]!, place.points.at(-1)!].some((end) => gap(end, at) <= JOINED)
    const band = !isCorner && isInside(place, ahead) ? bandOf(place, 0, place.length) : null
    if (!band) return most
    const exits = sidesOf(band, place.wall.id).flatMap(({ from, to }) => alongTo(ahead, direction, from, to) ?? []).filter((along) => along >= 0)
    return Math.max(most, clean(FINEST + Math.min(...exits)))
  }, 0)
}

/** What one sees and measures of a straight wall between two points of its line. */
export function stretchSeen({ walls }: Scene, from: Point, to: Point): { from: Point; to: Point } {
  const [direction, places] = [towards(from, to), [...walls.values()]]
  const [start, end] = [hiddenFrom(places, from, direction), hiddenFrom(places, to, times(direction, -1))]
  return start + end < gap(from, to) ? { from: going(from, direction, start), to: going(to, direction, -end) } : { from, to }
}

/** Where a wall ends that leaves a point and is seen over this length. */
export const endAfter = ({ walls }: Scene, from: Point, direction: Point, length: number): Point =>
  cleaned(going(from, direction, hiddenFrom([...walls.values()], from, direction) + length))

/**
 * The sides of a wall with the length that the plan draws: from corner to corner on the face that it follows, or along its
 * middle, and to the face of a wall that it stops against. The wall may already be another one than in the scene, with others
 * that change with it.
 */
export function sidesSeen(scene: Scene, wall: Wall, changed: readonly Wall[] = [wall]): Side[] {
  const sides = sidesOfWall(wall)
  const [place, faces] = [scene.walls.get(wall.id), facesIn(scene, wall.id)]
  if (!place || !faces || (wall.line === 'centre' && wall.path.bulges)) return sides
  const own = new Set(changed.map(({ id }) => id))
  const places = [...[...scene.walls.values()].filter((one) => !own.has(one.wall.id)), ...changed.map((one) => placeOf(scene.project, one))].filter((one) => one.wall.id !== wall.id)
  const { left, right } = faces
  const [from, to] = (['from', 'to'] as const).map((end) => (wall.line === 'centre' ? (left[end] + right[end]) / 2 : faces[wall.line as 'left' | 'right'][end])) as [number, number]
  /** Corners move together and stay as they are drawn. Another end may have left the wall that it was against. */
  const hidden = (at: Point, direction: Point, atCorner: number) =>
    (places.some(({ points }) => gap(points[0]!, at) <= JOINED || gap(points.at(-1)!, at) <= JOINED) ? clean(atCorner) : hiddenFrom(places, at, direction))
  return sides.map((side, i) => ({
    ...side,
    from: i === 0 ? going(side.from, side.direction, hidden(side.from, side.direction, from)) : side.from,
    to: i === sides.length - 1 ? going(side.to, side.direction, -hidden(side.to, times(side.direction, -1), place.length - to)) : side.to,
  }))
}
