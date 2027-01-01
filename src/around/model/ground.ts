import { ShapeUtils, Vector2 } from 'three'
import type { Point } from '../../core/types'
import { triangulate } from '../../ground/triangles'
import { boxOf, contains, signedArea, type Polygon } from '../../plan/polygon'
import type { Mesh, Relief } from '../types'

/** The height of the relief at a place of the extract. Outside, that of the nearest edge. */
export function heightsOf({ reach, step, across, heights }: Relief): (at: Point) => number {
  return ([x, y]) => {
    const [u, v] = [x, y].map((one) => Math.min(Math.max((one + reach) / step, 0), across - 1.000001)) as [number, number]
    const [column, row] = [Math.floor(u), Math.floor(v)]
    const [right, up] = [u - column, v - row]
    const at = row * across + column
    const mix = (a: number, b: number, share: number) => a + (b - a) * share
    return mix(mix(heights[at]!, heights[at + 1]!, right), mix(heights[at + across]!, heights[at + across + 1]!, right), up)
  }
}

/** The ground inside the building is drawn here when nothing else closes it, as the viewer does without surroundings. */
const PAD = -0.03
/** The sides of the cut stand just inside the walls, so that a basement hides them. */
const INSET = 0.02
/** A crossing of the relief nearer to the cut than this share of a step is left out. */
const BESIDE = 0.1
/** They go this much under the land of the architect, which has corners between theirs. */
const UNDER = 0.5

/** What is taken out of the relief. Its sides go to the floor of a building, `closed` or `open` below, or down `to` another ground. */
export interface Cut {
  footprint: readonly Polygon[]
  to: 'closed' | 'open' | ((at: Point) => number)
}

/**
 * The relief inside a circle, in project axes, with the building or its whole plot cut out: it neither floats nor is buried by the ground.
 * `place` goes from the extract to the project, `back` the other way, `height` is that of the ground in project axes.
 */
export function reliefMesh({ reach, step, across }: Relief, place: (at: Point) => Point, back: (at: Point) => Point, height: (at: Point) => number, { footprint, to }: Cut): Mesh {
  const positions: number[] = []
  const triangles: number[] = []
  const add = ([x, y]: Point, z: number) => positions.push(x, y, z) / 3 - 1
  const spot = (column: number, row: number): Point => [column * step - reach, row * step - reach]

  const rings = footprint.map(({ outer }) => outer.map(back))
  const holes = rings.map((ring) => {
    const { minX, minY, maxX, maxY } = boxOf(ring)
    return [minX, minY, maxX, maxY].map((v, i) => (i < 2 ? Math.floor((v + reach) / step - 0.2) : Math.ceil((v + reach) / step + 0.2))) as [number, number, number, number]
  })
  // One block of cells around the whole building, filled again by triangles that stop at its walls.
  const block = holes.length === 0 ? null : [0, 1, 2, 3].map((i) => (i < 2 ? Math.min : Math.max)(...holes.map((hole) => hole[i]!))) as [number, number, number, number]
  const isIn = block && block[0] >= 0 && block[1] >= 0 && block[2] < across && block[3] < across ? block : null

  const known = new Map<number, number>()
  const corner = (column: number, row: number) => {
    const key = row * across + column
    const before = known.get(key)
    if (before !== undefined) return before
    const at = place(spot(column, row))
    const index = add(at, height(at))
    known.set(key, index)
    return index
  }
  for (let row = 0; row < across - 1; row++) {
    for (let column = 0; column < across - 1; column++) {
      const [x, y] = spot(column + 0.5, row + 0.5)
      if (Math.hypot(x, y) > reach) continue
      if (isIn && column >= isIn[0] && column < isIn[2] && row >= isIn[1] && row < isIn[3]) continue
      const [a, b, c, d] = [corner(column, row), corner(column + 1, row), corner(column + 1, row + 1), corner(column, row + 1)]
      triangles.push(a, b, c, a, c, d)
    }
  }
  if (isIn) {
    const [left, low, right, top] = isIn
    const isTaken = (at: Point, margin = 0) => footprint.some((one) => contains(one, at, margin))
    const walls = footprint.map(({ outer }) => divided(outer, step).map((at) => add(at, height(at))))
    const all = walls.flat()
    for (let row = low; row <= top; row++) for (let column = left; column <= right; column++) {
      if (!isTaken(place(spot(column, row)), step * BESIDE)) all.push(corner(column, row))
    }
    const flat = (index: number): Point => [positions[index * 3]!, positions[index * 3 + 1]!]
    let before = 0
    const lines = walls.flatMap((wall) => {
      const first = before
      before += wall.length
      return wall.map((_, i) => [first + i, first + ((i + 1) % wall.length)] as const)
    })
    for (const face of triangulate(all.map(flat), lines).triangles) {
      const [a, b, c] = face.map((i) => flat(all[i]!)) as [Point, Point, Point]
      if (!isTaken([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3])) triangles.push(...upwards(face.map((i) => all[i]!), positions))
    }
  }

  const normals = upNormals(positions, triangles)
  for (const { outer } of isIn ? footprint : []) {
    const wall = divided(outer, step)
    const sign = signedArea(wall) > 0 ? 1 : -1
    wall.forEach((from, i) => {
      const next = wall[(i + 1) % wall.length]!
      const long = Math.hypot(next[0] - from[0], next[1] - from[1]) || 1
      const out: Point = [(sign * (next[1] - from[1])) / long, (-sign * (next[0] - from[0])) / long]
      const inside = ([x, y]: Point): Point => [x - out[0] * INSET, y - out[1] * INSET]
      // Under a building one looks at them from outside. Beside a lower land, from that land.
      const [facing, low, high] = typeof to === 'function'
        ? [-1, (at: Point) => Math.min(height(at), to(inside(at)) - UNDER), height] as const
        : [1, (at: Point) => Math.min(height(at), PAD), () => PAD] as const
      const [a, b, c, d] = [add(inside(from), low(from)), add(inside(next), low(next)), add(inside(next), high(next)), add(inside(from), high(from))]
      for (let n = 0; n < 4; n++) normals.push(Math.round(facing * out[0] * 32767), Math.round(facing * out[1] * 32767), 0, 0)
      triangles.push(...(sign * facing > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]))
    })
    if (to !== 'closed') continue
    const floor = outer.map((at) => add(at, PAD))
    for (let n = 0; n < floor.length; n++) normals.push(0, 0, 32767, 0)
    for (const face of ShapeUtils.triangulateShape(outer.map(([x, y]) => new Vector2(x, y)), [])) triangles.push(...upwards(face.map((i) => floor[i!]!), positions))
  }
  return { positions: new Float32Array(positions), normals: new Int16Array(normals), triangles: new Uint32Array(triangles) }
}

/** A point at least every `step`, so that the outline follows the relief. */
export const divided = (ring: readonly Point[], step: number): Point[] => ring.flatMap((from, i) => {
  const to = ring[(i + 1) % ring.length]!
  const count = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / step))
  return Array.from({ length: count }, (_, n): Point => [from[0] + ((to[0] - from[0]) * n) / count, from[1] + ((to[1] - from[1]) * n) / count])
})

function upwards([a, b, c]: number[], positions: readonly number[]): number[] {
  const [ax, ay, bx, by, cx, cy] = [a!, b!, c!].flatMap((i) => [positions[i * 3]!, positions[i * 3 + 1]!]) as [number, number, number, number, number, number]
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0 ? [a!, b!, c!] : [a!, c!, b!]
}

/** Smooth: each vertex takes the mean of the triangles around it. */
function upNormals(positions: readonly number[], triangles: readonly number[]): number[] {
  const sums = new Float64Array(positions.length)
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [triangles[i]! * 3, triangles[i + 1]! * 3, triangles[i + 2]! * 3]
    const [ux, uy, uz] = [0, 1, 2].map((n) => positions[b + n]! - positions[a + n]!) as [number, number, number]
    const [vx, vy, vz] = [0, 1, 2].map((n) => positions[c + n]! - positions[a + n]!) as [number, number, number]
    const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    for (const at of [a, b, c]) normal.forEach((v, n) => { sums[at + n]! += v })
  }
  const normals: number[] = []
  for (let i = 0; i < sums.length; i += 3) {
    const long = Math.hypot(sums[i]!, sums[i + 1]!, sums[i + 2]!) || 1
    normals.push(...[0, 1, 2].map((n) => Math.round((sums[i + n]! / long) * 32767)), 0)
  }
  return normals
}
