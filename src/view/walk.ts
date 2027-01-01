import { Box3, FrontSide, Vector3 } from 'three'
import { EYE_HEIGHT, GROUND, VISITOR } from './constants'
import type { Spot3 } from './frame'
import { firstHit, type Solid } from './solids'

/** Longer steps are divided, so that no wall is ever jumped over, however slow the pictures are. */
const STRIDE = 0.08
/** How far ahead there must be a floor. */
const EDGE = 0.12
const TALL = EYE_HEIGHT + VISITOR.head
/** Over every land. */
const HIGH = 10_000
/** Directions tried when the way is closed, so that the visitor slides along edges and out of corners. */
const DEVIATIONS = [0, 20, -20, 40, -40, 60, -60, 80, -80].map((angle) => (angle * Math.PI) / 180)

export type Floor = ReturnType<typeof createFloor>

<<<<<<< ours
/**
 * The building and the land as a visitor meets them: what one stands on, and what one bumps into. Without `land`, the ground is flat and
 * goes on everywhere.
 */
export function createFloor(building: () => Iterable<Solid>, land: () => readonly Solid[] = () => []) {
  const solids = function* () {
    yield* building()
    yield* land()
  }
  const isFlat = () => land().length === 0
=======
/** What is around the building: the height of the ground, and what one bumps into at a place. */
export interface Outside {
  ground(x: number, y: number): number
  obstacles(x: number, y: number): Iterable<Pick<Solid, 'box' | 'body'>>
}

const FLAT: Outside = { ground: () => GROUND, obstacles: () => [] }

/** The building as a visitor meets it: what one stands on, and what one bumps into. */
export function createFloor(solids: () => Iterable<Solid>, { ground, obstacles } = FLAT) {
>>>>>>> theirs
  const from = new Vector3()
  const down = new Vector3(0, 0, -1)
  const slab = new Box3()
  const moved = new Vector3()

  /** The highest surface to stand on, between a step above and a step below `z`. */
  function floorAt(x: number, y: number, z: number, reach: number = VISITOR.step): number | null {
    from.set(x, y, z + reach)
    const hit = firstHit(solids(), from, down, { far: 2 * reach, index: 'body', side: FrontSide })
<<<<<<< ours
    if (hit && (hit.point.z >= GROUND || !isFlat())) return hit.normal.z > 0.6 ? hit.point.z : null
    return isFlat() && Math.abs(GROUND - z) <= reach ? GROUND : null
  }

  /** The ground outside, whatever stands over it. */
  function groundAt(x: number, y: number): number | null {
    if (isFlat()) return GROUND
    return firstHit(land(), from.set(x, y, HIGH), down, { index: 'body', side: FrontSide })?.point.z ?? null
=======
    const earth = ground(x, y)
    if (hit && hit.point.z >= earth) return hit.normal.z > 0.6 ? hit.point.z : null
    return Math.abs(earth - z) <= reach ? earth : null
>>>>>>> theirs
  }

  /** Moves a standing visitor out of what is too near. Returns null when there is no room. `room` is wanted around the shoulders. */
  function pushOut(x: number, y: number, z: number, room = 0): [number, number] | null {
    const radius = VISITOR.radius + room
    const [low, high] = [z + VISITOR.step, z + TALL]
    // The legs are thinner, or the risers ahead would stop the visitor in the narrow part of a turning stair.
    const parts = [[low, z + VISITOR.knee, VISITOR.legs + Math.min(0, room)], [z + VISITOR.knee, high, radius]] as const
    for (let turn = 0; turn < 6; turn++) {
      let deepest = 0.0005
      let push: [number, number] | null = null
      let closed = false
      slab.min.set(x - radius, y - radius, low)
      slab.max.set(x + radius, y + radius, high)
      for (const solid of [...solids(), ...obstacles(x, y)]) {
        if (!solid.box.intersectsBox(slab)) continue
        solid.body()?.shapecast({
          intersectsBounds: (box) => box.intersectsBox(slab),
          intersectsTriangle: ({ a, b, c }) => {
            for (const [from, to, wide] of parts) {
              const near = nearest(a, b, c, x, y, from, to)
              if (!near) continue
              const depth = wide - near.distance
              if (near.inside) closed = true
              else if (depth > deepest) {
                deepest = depth
                const size = near.distance || 1
                push = [((x - near.x) / size) * depth, ((y - near.y) / size) * depth]
              }
            }
            return false
          },
        })
      }
      if (closed) return null
      if (!push) return [x, y]
      x += push[0]
      y += push[1]
    }
    return null
  }

  /** How far a place is from the nearest part of the building. */
  function away(x: number, y: number): number {
    let least = Infinity
    for (const { box } of building()) {
      if (!box.isEmpty()) least = Math.min(least, Math.hypot(Math.max(box.min.x - x, 0, x - box.max.x), Math.max(box.min.y - y, 0, y - box.max.y)))
    }
    return least
  }

  /** One short step. Returns null when it is not possible. */
  function stride([x, y, z]: Spot3, dx: number, dy: number): Spot3 | null {
    const way = Math.hypot(dx, dy)
    // On a stair the body is already as high as the step it reaches, or the riser after it would stop it.
    const reached = Math.max(z, floorAt(x + dx, y + dy, z) ?? z)
    const free = pushOut(x + dx, y + dy, reached)
    if (!free) return null
    const height = floorAt(free[0], free[1], z)
    if (height === null) return null
    if (Math.abs(height - reached) > 0.001) {
      // Higher or lower the visitor meets other things, such as a ceiling above a stair.
      const again = pushOut(free[0], free[1], height)
      if (!again || Math.hypot(again[0] - free[0], again[1] - free[1]) > 0.02) return null
    }
    const [gx, gy] = [free[0] - x, free[1] - y]
    const gone = Math.hypot(gx, gy)
    if (gone > 1e-6 && floorAt(free[0] + (gx / gone) * EDGE, free[1] + (gy / gone) * EDGE, height, VISITOR.step * 1.5) === null) return null
    // Being pushed back is not a way forward.
    if (gx * dx + gy * dy < 0.05 * way * way) return null
    const far = away(free[0], free[1])
    if (far > VISITOR.roam && far > away(x, y)) return null
    return [free[0], free[1], height]
  }

  return {
    floorAt,

    /** Walks as far as the building allows, along walls and edges rather than against them. */
    walk(at: Spot3, dx: number, dy: number): Spot3 {
      const strides = Math.ceil(Math.hypot(dx, dy) / STRIDE)
      for (let i = 0; i < strides; i++) {
        let next: Spot3 | null = null
        for (const angle of DEVIATIONS) {
          const [c, s] = [Math.cos(angle), Math.sin(angle)]
          const by = c / strides
          next = stride(at, (dx * c - dy * s) * by, (dx * s + dy * c) * by)
          if (next) break
        }
        if (!next) return at
        at = next
      }
      return at
    },

    /** The last place on the straight way to `end` that is not too far from the building. */
    lastPlace([x, y]: Spot3, end: Spot3): Spot3 {
      const [dx, dy] = [end[0] - x, end[1] - y]
      for (let part = 1; part > 0; part -= 0.02) {
<<<<<<< ours
        const spot = [x + dx * part, y + dy * part] as const
        if (away(...spot) <= VISITOR.roam) return part === 1 ? end : [...spot, groundAt(...spot) ?? end[2]]
=======
        if (away(x + dx * part, y + dy * part) <= VISITOR.roam) return part === 1 ? end : [x + dx * part, y + dy * part, ground(x + dx * part, y + dy * part)]
>>>>>>> theirs
      }
      return end
    },

    /** The height of the floor when someone who comes from height `z` can stand there, with some more room if asked. */
    stand(x: number, y: number, z: number, room = -0.005): number | null {
      const height = floorAt(x, y, z)
      if (height === null) return null
      const free = pushOut(x, y, height, room)
      return free && Math.hypot(free[0] - x, free[1] - y) < 0.001 ? height : null
    },

    /** The nearest place where someone can stand. */
    nearestPlace([x, y, z]: Spot3): Spot3 | null {
      for (let away = 0; away <= 4; away += 0.15) {
        const count = Math.max(1, Math.ceil((away * 2 * Math.PI) / 0.2))
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * 2 * Math.PI
          const spot = [x + away * Math.cos(angle), y + away * Math.sin(angle)] as const
          // A place chosen on a plan can be a little above or below the real floor.
          const height = floorAt(...spot, z, 1)
          if (height !== null && this.stand(...spot, height) !== null) return [...spot, height]
        }
      }
      return null
    },

    /** The direction with the longest free view, in radians. */
    longestView([x, y, z]: Spot3): number {
      let best = { angle: 0, far: -1 }
      for (let i = 0; i < 24; i++) {
        const angle = (i / 24) * 2 * Math.PI
        moved.set(Math.cos(angle), Math.sin(angle), 0)
        const far = firstHit(solids(), from.set(x, y, z + EYE_HEIGHT), moved, { far: 30 })?.distance ?? 30
        if (far > best.far + 0.01) best = { angle, far }
      }
      return best.angle
    },
  }
}

const spots = new Float64Array(24)
const clipped = new Float64Array(24)

/** The place of a triangle nearest to a vertical line in plan, counting only what lies between two heights. */
function nearest(a: Vector3, b: Vector3, c: Vector3, x: number, y: number, low: number, high: number): { x: number; y: number; distance: number; inside: boolean } | null {
  spots.set([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z])
  let count = clip(spots, 3, clipped, low, 1)
  count = clip(clipped, count, spots, -high, -1)
  if (count === 0) return null
  let best = { x: 0, y: 0, distance: Infinity, inside: false }
  let [left, right] = [false, false]
  for (let i = 0; i < count; i++) {
    const j = ((i + 1) % count) * 3
    const [px, py] = [spots[i * 3]!, spots[i * 3 + 1]!]
    const [ex, ey] = [spots[j]! - px, spots[j + 1]! - py]
    const side = ex * (y - py) - ey * (x - px)
    if (side > 1e-9) left = true
    if (side < -1e-9) right = true
    const t = Math.max(0, Math.min(1, ((x - px) * ex + (y - py) * ey) / (ex * ex + ey * ey || 1)))
    const [nx, ny] = [px + ex * t, py + ey * t]
    const distance = Math.hypot(x - nx, y - ny)
    if (distance < best.distance) best = { x: nx, y: ny, distance, inside: false }
  }
  // On the same side of every edge: the line goes through the triangle, unless it is upright and has no surface in plan.
  const flat = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) > 1e-6
  return flat && left !== right ? { ...best, inside: true } : best
}

/** Keeps the part of a polygon where `sign * z >= limit`. */
function clip(points: Float64Array, count: number, out: Float64Array, limit: number, sign: number): number {
  let kept = 0
  const keep = (px: number, py: number, pz: number) => {
    out[kept * 3] = px
    out[kept * 3 + 1] = py
    out[kept++ * 3 + 2] = pz
  }
  for (let i = 0; i < count; i++) {
    const p = i * 3
    const q = ((i + 1) % count) * 3
    const [za, zb] = [points[p + 2]! * sign - limit, points[q + 2]! * sign - limit]
    if (za >= 0) keep(points[p]!, points[p + 1]!, points[p + 2]!)
    if (za >= 0 !== zb >= 0) {
      const t = za / (za - zb)
      keep(points[p]! + (points[q]! - points[p]!) * t, points[p + 1]! + (points[q + 1]! - points[p + 1]!) * t, points[p + 2]! + (points[q + 2]! - points[p + 2]!) * t)
    }
  }
  return kept
}
