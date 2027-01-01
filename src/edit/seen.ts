import type { Id, Wall } from '../core/types'
import { clean } from '../core/values'
import { clearOf, facesOf, type Stretch } from '../plan/faces'
import { from as going } from './plane'
import { sidesOfWall, type Scene, type Side, type WallPlace } from './scene'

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
 * The sides of a wall with the length that the plan draws. Along a face, the first and the last one go from corner to corner.
 * The wall may already be another one than in the scene: it meets the same walls.
 */
export function sidesSeen(scene: Scene, wall: Wall): Side[] {
  const sides = sidesOfWall(wall)
  const [place, faces] = [scene.walls.get(wall.id), facesIn(scene, wall.id)]
  if (!place || !faces || wall.line === 'centre') return sides
  const [start, end] = [clean(faces[wall.line].from), clean(place.length - faces[wall.line].to)]
  return sides.map((side, i) => ({
    ...side,
    from: i === 0 ? going(side.from, side.direction, start) : side.from,
    to: i === sides.length - 1 ? going(side.to, side.direction, -end) : side.to,
  }))
}
