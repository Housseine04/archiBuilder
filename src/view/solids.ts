import { BufferAttribute, BufferGeometry, Box3, DoubleSide, Ray, Vector3, type Intersection, type Side, type Vector4 } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import type { Id } from '../core/types'
import type { Piece, Shape } from '../shapes/types'

/** The volumes of one shape, with an index that is built when a ray or the visitor first comes near. */
export interface Solid {
  id: Id
  shape: Shape
  /** Without the linings: a lining is a colour in front of something else, which is what one touches. */
  pieces: readonly Piece[]
  box: Box3
  /** What a finger can touch. */
  touch(): MeshBVH | null
  /** What stops the visitor. */
  body(): MeshBVH | null
}

/** Door leaves and bays let the visitor through, and furniture never blocks a visit. */
const stops = ({ role, isWayThrough }: Piece) => role !== 'leaf' && role !== 'furniture' && !isWayThrough

export function createSolid(shape: Shape): Solid {
  const box = new Box3()
  const at = new Vector3()
  const pieces = shape.pieces.filter(({ role }) => role !== 'lining')
  for (const { positions } of pieces) {
    for (let i = 0; i < positions.length; i += 3) box.expandByPoint(at.set(positions[i]!, positions[i + 1]!, positions[i + 2]!))
  }
  let touch: MeshBVH | null | undefined
  let body: MeshBVH | null | undefined
  return {
    id: shape.id,
    shape,
    pieces,
    box,
    touch: () => (touch === undefined ? (touch = indexed(pieces)) : touch),
    body: () => (body === undefined ? (body = indexed(pieces.filter(stops))) : body),
  }
}

function indexed(pieces: readonly Piece[]): MeshBVH | null {
  const vertices = pieces.reduce((sum, piece) => sum + piece.positions.length, 0)
  const corners = pieces.reduce((sum, piece) => sum + piece.indices.length, 0)
  if (corners === 0) return null
  const positions = new Float32Array(vertices)
  const indices = new Uint32Array(corners)
  let [v, c] = [0, 0]
  for (const piece of pieces) {
    positions.set(piece.positions, v)
    for (let i = 0; i < piece.indices.length; i++) indices[c + i] = piece.indices[i]! + v / 3
    v += piece.positions.length
    c += piece.indices.length
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setIndex(new BufferAttribute(indices, 1))
  return new MeshBVH(geometry)
}

interface Hit {
  id: Id
  distance: number
  point: Vector3
  /** Towards the side from which the ray comes. */
  normal: Vector3
}

const ray = new Ray()
const corner = new Vector3()

/** Where a solid is on the screen: how much it is raised, and the part of the line on which it is not cut away. */
export interface Sight {
  lift: number
  near: number
  far: number
}

/** The part of a line that a plane leaves of what is raised by `lift`. What lies beyond the plane is hidden. */
export function sightPast(plane: Vector4 | null, lift: number, origin: Vector3, direction: Vector3): Sight | null {
  if (!plane) return { lift, near: 0, far: Infinity }
  const { x, y, z, w } = plane
  const room = w - (origin.x * x + origin.y * y + origin.z * z)
  const towards = direction.x * x + direction.y * y + direction.z * z
  if (room >= 0) return { lift, near: 0, far: towards > 0 ? room / towards : Infinity }
  return towards < 0 ? { lift, near: room / towards, far: Infinity } : null
}

interface Search {
  far?: number
  /** Null when the solid is hidden. */
  sight?: (solid: Solid) => Sight | null
  index?: 'touch' | 'body'
  side?: Side
}

const WHOLE: Sight = { lift: 0, near: 0, far: Infinity }

/** The first surface on a line. `direction` has a length of 1. */
export function firstHit(
  solids: Iterable<Solid>, origin: Vector3, direction: Vector3, { far = Infinity, sight = () => WHOLE, index = 'touch', side = DoubleSide }: Search,
): Hit | null {
  let best = null as Hit | null
  for (const solid of solids) {
    if (solid.box.isEmpty()) continue
    const seen = sight(solid)
    if (!seen) continue
    ray.origin.copy(origin)
    ray.origin.z -= seen.lift
    ray.direction.copy(direction)
    const limit = Math.min(best?.distance ?? far, seen.far)
    if (!solid.box.containsPoint(ray.origin)) {
      const enter = ray.intersectBox(solid.box, corner)
      if (!enter || enter.distanceTo(ray.origin) > limit) continue
    }
    const hit: Intersection | null | undefined = solid[index]()?.raycastFirst(ray, side, seen.near, limit)
    if (!hit) continue
    const normal = hit.face!.normal.clone()
    if (normal.dot(direction) > 0) normal.negate()
    const point = hit.point.clone()
    point.z += seen.lift
    best = { id: solid.id, distance: hit.distance, point, normal }
  }
  return best
}
