import type { Id, Point, Project } from '../core/types'
import { contains } from '../plan/polygon'
import { nearestOn } from './plane'
import { isNear, sceneOf, type Placed, type Scene } from './scene'
import type { Touch } from './types'

/** Floors and roofs lie under everything else. The floor comes first: it is the one that the plan shows. */
const GROUND: Partial<Record<Placed['type'], number>> = { slab: 1, footing: 2, roof: 3 }

export function pick(project: Project, storey: Id, touch: Touch): Id | null {
  return under(sceneOf(project, storey), touch)[0]?.id ?? null
}

/** One of the things under a point. */
interface Found {
  id: Id
  /** A floor, a footing or a roof, under everything else. */
  isGround: boolean
}

/** Everything under a point: what is touched before what is only near, the smallest first, floors last. */
export function under(scene: Scene, { at, reach }: Touch): Found[] {
  return scene.placed
    .flatMap((placed) => {
      const distance = within(placed, at, reach)
      if (distance === null) return []
      const isTouched = distance === 0 || placed.type === 'room' || placed.type === 'railing'
      return [{ id: placed.id, order: [GROUND[placed.type] ?? 0, isTouched ? 0 : 1, isTouched ? placed.size : distance] }]
    })
    .sort((a, b) => a.order[0]! - b.order[0]! || a.order[1]! - b.order[1]! || a.order[2]! - b.order[2]!)
    .map(({ id, order }) => ({ id, isGround: order[0]! > 0 }))
}

/** The distance to something, or null when it is out of reach. */
function within(placed: Placed, at: Point, reach: number): number | null {
  if (!isNear(placed.box, at, reach)) return null
  const distance = distanceTo(placed, at)
  return distance > reach ? null : distance
}

/** 0 inside. */
function distanceTo({ body, line }: Placed, at: Point): number {
  if (body && contains(body, at)) return 0
  const rings = body ? [body.outer, ...body.holes].map((ring) => [...ring, ring[0]!]) : [line]
  let least = Infinity
  for (const points of rings) {
    if (points.length === 1) least = Math.hypot(points[0]![0] - at[0], points[0]![1] - at[1])
    for (let i = 1; i < points.length; i++) least = Math.min(least, nearestOn(at, points[i - 1]!, points[i]!).gap)
  }
  return least
}
