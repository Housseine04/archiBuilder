import { Box3, BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import type { Point } from '../../core/types'
import { boxOf, contains, gapToRing } from '../../plan/polygon'
import { GROUND, VISITOR } from '../../view/constants'
import type { Spot3 } from '../../view/frame'
import type { Solid } from '../../view/solids'
import { OWNER, type AroundModel } from '../types'
import { groundUnder } from './under'

export type Obstacle = Pick<Solid, 'box' | 'body'>

/** The neighbourhood as the camera and a visitor meet it. */
export interface Land {
  /** The height of the ground at a place, from level 0.00. */
  ground(x: number, y: number): number
  /** Whether the building stands at a place. */
  isBuilt(x: number, y: number): boolean
  /** The neighbours near a place. None inside the building: a map that is a little wrong would put their walls in its rooms. */
  obstacles(x: number, y: number): readonly Obstacle[]
}

/** The maps are right to a few decimetres: over this distance from the building, they come to its floor, so that no door is ever closed by them. */
const EASE = 2

export function landOf(model: AroundModel): Land {
  const { footprint, land } = model
  const limits = boxOf(footprint.length > 0 ? footprint.flatMap(({ outer }) => outer) : [[0, 0]])
  const outside = (x: number, y: number) => Math.hypot(Math.max(limits.minX - x, 0, x - limits.maxX), Math.max(limits.minY - y, 0, y - limits.maxY))
  const isInside = (x: number, y: number) => outside(x, y) === 0 && footprint.some((part) => contains(part, [x, y]))
  let obstacles: Obstacle[] | null = null

  /** Only those that a visitor can reach: looking at all of them would make every step slow. */
  const find = () => solidsOf(model, ([x, y], wide) => outside(x, y) - wide < VISITOR.roam + VISITOR.radius)

  return {
    ground(x, y) {
      const height = groundUnder(model, x, y)
      if (footprint.length === 0 || outside(x, y) >= EASE || (land && contains(land.outline, [x, y]))) return height
      if (isInside(x, y)) return GROUND
      const share = Math.min(1, Math.min(...footprint.map(({ outer }) => gapToRing(outer, x, y))) / EASE)
      return GROUND + (height - GROUND) * share * share * (3 - 2 * share)
    },
    isBuilt: isInside,
    obstacles: (x, y) => (isInside(x, y) ? [] : (obstacles ??= find())),
  }
}

/** Where a line first goes under the ground, within `far`. Steps of a part of that distance are short enough for the hills of a map. */
export function groundHit(ground: Land['ground'], [x, y, z]: Spot3, [dx, dy, dz]: Spot3, far: number): number | null {
  const over = (at: number) => z + dz * at - ground(x + dx * at, y + dy * at)
  const step = far / 400
  let before = 0
  for (let at = step; at <= far; at += step) {
    if (over(at) > 0) {
      before = at
      continue
    }
    let after = at
    for (let i = 0; i < 12; i++) {
      const middle = (before + after) / 2
      if (over(middle) > 0) before = middle
      else after = middle
    }
    return after
  }
  return null
}

/** Each neighbour apart, with an index that is made when the visitor first comes near. */
function solidsOf({ standing, volumes: { positions, triangles, owners } }: AroundModel, isNear: (middle: Point, wide: number) => boolean): Obstacle[] {
  const faces = new Map<number, number[]>()
  for (let owner = 0; owner < standing.length / OWNER; owner++) {
    const [x, y, wide] = standing.subarray(owner * OWNER) as unknown as [number, number, number]
    if (isNear([x, y], wide)) faces.set(owner, [])
  }
  for (let i = 0; i < triangles.length; i += 3) faces.get(owners[triangles[i]!]!)?.push(triangles[i]!, triangles[i + 1]!, triangles[i + 2]!)
  return [...faces.values()].filter((corners) => corners.length > 0).map((corners) => {
    const box = new Box3()
    const at = new Vector3()
    const places = new Float32Array(corners.length * 3)
    corners.forEach((corner, i) => {
      at.fromArray(positions, corner * 3).toArray(places, i * 3)
      box.expandByPoint(at)
    })
    let index: MeshBVH | null = null
    return {
      box,
      body: () => (index ??= new MeshBVH(new BufferGeometry().setAttribute('position', new BufferAttribute(places, 3)))),
    }
  })
}
