import type { Id, Point } from '../core/types'
import type { Piece, Shape } from '../shapes/types'

/**
 * How the building is looked at, from far away: u goes to the right of the picture, v upwards, and depth away from the
 * viewer. The depth is measured from the plane of a section, and from the origin of the project for a façade.
 */
export interface View {
  right: Point
  ahead: Point
  /** Depth of the origin of the project. */
  start: number
}

export const viewTowards = (degrees: number): View => {
  const angle = (degrees * Math.PI) / 180
  const clean = (value: number) => Math.round(value * 1e12) / 1e12
  const [x, y] = [clean(Math.cos(angle)), clean(Math.sin(angle))]
  return { ahead: [x, y], right: [y, -x], start: 0 }
}

/** How far to the right of the picture a place is. */
export const across = ({ right }: View) => ([x, y]: Point): number => x * right[0] + y * right[1]

/** What the drawing says about a surface. Surfaces with the same look and in the same plane are drawn as one. */
export interface Look {
  key: string
  role: Piece['role']
  type: Shape['type'] | 'screen'
  finish: Id | null
  colour?: string
}

/** A closed volume seen in a view. */
export interface Body {
  look: Look
  shape: Id
  /** u, v and depth of each corner. */
  points: Float64Array
  indices: ArrayLike<number>
  /** For the layers of walls, slabs and roofs. */
  layer?: Piece['layer']
  /** Its look where it is cut, when it is made of something else than what it shows. */
  inside?: string
  /** Glass that lets the façade behind it be seen, such as the panel of a railing. */
  isClear: boolean
  /** What its depth has been multiplied by. Its creases stay those of its real shape. */
  flattened?: number
}

export function bodyOf(shape: Shape, piece: Piece, { right, ahead, start }: View): Body {
  const { positions, indices, finish, behind, colour, role, layer } = piece
  const points = new Float64Array(positions.length)
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y] = [positions[i]!, positions[i + 1]!]
    points[i] = x * right[0] + y * right[1]
    points[i + 1] = positions[i + 2]!
    points[i + 2] = x * ahead[0] + y * ahead[1] + start
  }
  const kind = role === 'layer' || role === 'body' ? 'solid' : role
  const keyOf = (own: Id | null) => `${kind} ${own ?? ''} ${colour ?? ''}`
  return {
    ...(behind !== undefined && { inside: keyOf(behind) }),
    look: { key: keyOf(finish), role, type: shape.type, finish, ...(colour && { colour }) },
    shape: shape.id, points, indices, layer, isClear: shape.type === 'railing' && role === 'glass',
  }
}

/** An edge of a volume that can be a line of the drawing. */
export interface Edge {
  body: Body
  /** u, v and depth of both ends. */
  a: readonly [number, number, number]
  b: readonly [number, number, number]
}

/** A triangle turned towards the viewer. Its depth is `du * u + dv * v + d`. */
export interface Front {
  body: Body
  u: readonly [number, number, number]
  v: readonly [number, number, number]
  du: number
  dv: number
  d: number
  near: number
  far: number
}

/** Smaller angles between two faces belong to a rounded surface, which has no edge. */
const CREASE = Math.cos((22 * Math.PI) / 180)
/** Faces seen exactly from the side hide nothing. */
const EDGE_ON = 1e-9

/** The triangles of a volume that face the viewer, and the edges that can be seen: its outline and its creases. */
export function facesOf(body: Body): { fronts: Front[]; edges: Edge[] } {
  const { points, indices, flattened = 1 } = body
  const count = indices.length / 3
  const normals = new Float64Array(count * 3)
  const fronts: Front[] = []
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [indices[3 * t]! * 3, indices[3 * t + 1]! * 3, indices[3 * t + 2]! * 3]
    const [bu, bv, bd] = [points[b]! - points[a]!, points[b + 1]! - points[a + 1]!, points[b + 2]! - points[a + 2]!]
    const [cu, cv, cd] = [points[c]! - points[a]!, points[c + 1]! - points[a + 1]!, points[c + 2]! - points[a + 2]!]
    const [nu, nv, nd] = [(bv * cd - bd * cv) / flattened, (bd * cu - bu * cd) / flattened, bu * cv - bv * cu]
    const size = Math.hypot(nu, nv, nd)
    if (size === 0) continue
    normals.set([nu / size, nv / size, nd / size], 3 * t)
    if (nd / size <= EDGE_ON) continue
    const [du, dv] = [(-nu * flattened) / nd, (-nv * flattened) / nd]
    fronts.push({
      body, du, dv, d: points[a + 2]! - du * points[a]! - dv * points[a + 1]!,
      u: [points[a]!, points[b]!, points[c]!], v: [points[a + 1]!, points[b + 1]!, points[c + 1]!],
      near: Math.min(points[a + 2]!, points[b + 2]!, points[c + 2]!), far: Math.max(points[a + 2]!, points[b + 2]!, points[c + 2]!),
    })
  }

  const edges: Edge[] = []
  const first = new Map<number, number>()
  const vertices = points.length / 3
  const place = (vertex: number) => [points[3 * vertex]!, points[3 * vertex + 1]!, points[3 * vertex + 2]!] as const
  for (let t = 0; t < count; t++) {
    for (let k = 0; k < 3; k++) {
      const [i, j] = [indices[3 * t + k]!, indices[3 * t + ((k + 1) % 3)]!]
      const key = i < j ? i * vertices + j : j * vertices + i
      const other = first.get(key)
      if (other === undefined) {
        first.set(key, t)
        continue
      }
      const [one, two] = [normals[3 * t + 2]! > EDGE_ON, normals[3 * other + 2]! > EDGE_ON]
      if (!one && !two) continue
      const cosine = normals[3 * t]! * normals[3 * other]! + normals[3 * t + 1]! * normals[3 * other + 1]! + normals[3 * t + 2]! * normals[3 * other + 2]!
      if (one && two && cosine > CREASE) continue
      edges.push({ body, a: place(i), b: place(j) })
    }
  }
  return { fronts, edges }
}
