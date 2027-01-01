import { ShapeUtils, Vector2 } from 'three'
import type { Point } from '../../core/types'
import { signedArea, type Polygon } from '../../plan/polygon'
import { normalOf } from '../read/solids'
import type { Neighbour } from '../types'
import { divided } from './ground'

/** Walls go this far into the ground, so that no gap shows where the relief is not as the map of buildings has it. */
const BURIED = 0.4
/** An edge between two faces that are nearly in the same plane is not drawn. The cosine of 20 degrees. */
const FLAT = 0.94
/** Shorter edges only make dark spots from where a neighbour is seen. */
const SHORTEST = 0.7
/** How far above the ground the outline of a neighbour without a height is drawn. */
const OVER = 0.06

/** Collects every neighbour and tree in one geometry. */
export function createVolumes() {
  const positions: number[] = []
  const normals: number[] = []
  const triangles: number[] = []
  const owners: number[] = []
  const ends: number[] = []
  const endOwners: number[] = []

  function face(corners: ReadonlyArray<readonly [number, number, number]>, owner: number, holes: ReadonlyArray<ReadonlyArray<readonly [number, number, number]>> = []) {
    const flat = corners.flat()
    const normal = normalOf(flat, corners.map((_, i) => i))
    const long = Math.hypot(...normal)
    if (long < 1e-6) return
    const first = positions.length / 3
    for (const corner of [corners, ...holes].flat()) {
      positions.push(...corner)
      normals.push(...normal.map((v) => Math.round((v / long) * 32767)), 0)
      owners.push(owner)
    }
    if (corners.length <= 4 && holes.length === 0 && isConvex(corners, normal)) {
      for (let i = 2; i < corners.length; i++) triangles.push(first, first + i - 1, first + i)
      return
    }
    // Seen along its largest side, and turned so that it keeps its direction.
    const axis = [0, 1, 2].reduce((best, i) => (Math.abs(normal[i]!) > Math.abs(normal[best]!) ? i : best), 0)
    const [u, v] = normal[axis]! > 0 ? [(axis + 1) % 3, (axis + 2) % 3] : [(axis + 2) % 3, (axis + 1) % 3]
    const laid = (ring: ReadonlyArray<readonly [number, number, number]>) => ring.map((corner) => new Vector2(corner[u!], corner[v!]))
    for (const triangle of ShapeUtils.triangulateShape(laid(corners), holes.map(laid))) triangles.push(...triangle.map((i) => first + i))
  }

  const edge = (from: readonly number[], to: readonly number[], owner: number) => {
    ends.push(...from, ...to)
    endOwners.push(owner)
  }

  return {
    edge,

    /** With the faces that the map gives. `height` is that of the ground, `stretch` the correction of the architect. */
    solid({ volume }: Neighbour, owner: number, place: (at: Point) => Point, zero: number, height: (at: Point) => number, stretch: number) {
      const { points, faces } = volume!
      let low = Infinity
      for (let i = 2; i < points.length; i += 3) low = Math.min(low, points[i]!)
      const corners = Array.from({ length: points.length / 3 }, (_, i): [number, number, number] => {
        const [x, y] = place([points[i * 3]!, points[i * 3 + 1]!])
        const z = points[i * 3 + 2]!
        const isLow = z < low + 0.3
        return [x, y, isLow ? Math.min(z - zero, height([x, y])) - BURIED : low - zero + (z - low) * stretch]
      })
      const isLow = (i: number) => points[i * 3 + 2]! < low + 0.3
      const sides = new Map<string, { from: number; to: number; normals: number[][] }>()
      for (const one of faces) {
        face(one.map((i) => corners[i]!), owner)
        const normal = normalOf(points, one)
        const long = Math.hypot(...normal) || 1
        one.forEach((to, i) => {
          const from = one[(i || one.length) - 1]!
          const key = from < to ? `${from} ${to}` : `${to} ${from}`
          const side = sides.get(key) ?? { from, to, normals: [] }
          side.normals.push(normal.map((v) => v / long))
          sides.set(key, side)
        })
      }
      for (const { from, to, normals: [a, b] } of sides.values()) {
        if (isLow(from) && isLow(to)) continue
        if (a && b && a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! > FLAT) continue
        const [p, q] = [corners[from]!, corners[to]!]
        if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > SHORTEST) edge(p, q, owner)
      }
    },

    /** An outline raised to a height, with a flat roof. Above a passage, it also has an underside. */
    block(footprint: readonly Polygon[], owner: number, height: (at: Point) => number, bottom: number | null, top: number) {
      for (const { outer, holes } of footprint) {
        for (const ring of [outer, ...holes]) {
          ring.forEach((to, i) => {
            const from = ring[(i || ring.length) - 1]!
            const before = ring[(i || ring.length) - 2] ?? ring[ring.length + i - 2]!
            const [a, b] = [bottom ?? height(from) - BURIED, bottom ?? height(to) - BURIED]
            face([[...from, a], [...to, b], [...to, top], [...from, top]], owner)
            if (Math.hypot(to[0] - from[0], to[1] - from[1]) > SHORTEST) edge([...from, top], [...to, top], owner)
            if (isCorner(before, from, to)) edge([...from, a], [...from, top], owner)
          })
        }
        const at = (z: number) => (ring: readonly Point[]) => ring.map(([x, y]) => [x, y, z] as const)
        face(at(top)(outer), owner, holes.map(at(top)))
        if (bottom !== null) face(at(bottom)(outer).reverse(), owner, holes.map((hole) => at(bottom)(hole).reverse()))
      }
    },

    /** Only where it stands: its height is not known. */
    outline(footprint: readonly Polygon[], owner: number, height: (at: Point) => number) {
      for (const { outer, holes } of footprint) {
        for (const ring of [outer, ...holes]) {
          const spots = divided(ring, 6).map((at) => [...at, height(at) + OVER])
          spots.forEach((to, i) => edge(spots[(i || spots.length) - 1]!, to, owner))
        }
      }
    },

    done: () => ({
      volumes: { positions: new Float32Array(positions), normals: new Int16Array(normals), triangles: new Uint32Array(triangles), owners: new Uint16Array(owners) },
      edges: { ends: new Float32Array(ends), owners: new Uint16Array(endOwners) },
    }),
  }
}

const isCorner = (a: Point, b: Point, c: Point) => {
  const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]]
  return ux * vx + uy * vy < FLAT * Math.hypot(ux, uy) * Math.hypot(vx, vy)
}

function isConvex(corners: ReadonlyArray<readonly [number, number, number]>, normal: readonly number[]): boolean {
  return corners.every((b, i) => {
    const [a, c] = [corners[(i || corners.length) - 1]!, corners[(i + 1) % corners.length]!]
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - b[0], c[1] - b[1], c[2] - b[2]]
    return (uy * vz - uz * vy) * normal[0]! + (uz * vx - ux * vz) * normal[1]! + (ux * vy - uy * vx) * normal[2]! >= 0
  })
}

/** An outline that turns to the left, whose holes turn to the right, in project axes. */
export const laid = ({ outer, holes }: Polygon, place: (at: Point) => Point): Polygon => {
  const turned = (ring: readonly Point[], sign: number) => {
    const points = ring.map(place)
    return Math.sign(signedArea(points)) === sign ? points : points.reverse()
  }
  return { outer: turned(outer, 1), holes: holes.map((hole) => turned(hole, -1)) }
}
