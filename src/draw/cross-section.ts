import type { Point } from '../core/types'
import { contains, signedArea, tidy, type Polygon } from '../plan/polygon'
import type { Body } from './faces'

/** A volume that only touches the plane is not cut. In metres. */
const TOUCH = 1e-5

/** What a plane of depth 0 cuts out of a closed volume. */
export function crossSection({ points, indices }: Pick<Body, 'points' | 'indices'>): Polygon[] {
  let deepest = -Infinity
  let nearest = Infinity
  for (let i = 2; i < points.length; i += 3) {
    deepest = Math.max(deepest, points[i]!)
    nearest = Math.min(nearest, points[i]!)
  }
  if (deepest <= TOUCH || nearest >= -TOUCH) return []

  const isBehind = (vertex: number) => points[3 * vertex + 2]! >= -TOUCH / 10
  /** From each cut edge of the volume to the next one around the cut. */
  const next = new Map<number, number>()
  const places = new Map<number, Point>()
  const count = points.length / 3
  const cross = (i: number, j: number): number => {
    const [a, b] = i < j ? [i, j] : [j, i]
    const key = a * count + b
    if (!places.has(key)) {
      const [da, db] = [points[3 * a + 2]!, points[3 * b + 2]!]
      const t = Math.min(1, Math.max(0, da / (da - db)))
      places.set(key, [points[3 * a]! + (points[3 * b]! - points[3 * a]!) * t, points[3 * a + 1]! + (points[3 * b + 1]! - points[3 * a + 1]!) * t])
    }
    return key
  }
  for (let t = 0; t < indices.length; t += 3) {
    const corners = [indices[t]!, indices[t + 1]!, indices[t + 2]!] as const
    let [entry, exit] = [-1, -1]
    for (let k = 0; k < 3; k++) {
      const [i, j] = [corners[k]!, corners[(k + 1) % 3]!]
      if (isBehind(i) === isBehind(j)) continue
      if (isBehind(i)) exit = cross(i, j)
      else entry = cross(i, j)
    }
    if (entry >= 0) next.set(entry, exit)
  }

  const rings: Point[][] = []
  for (const start of next.keys()) {
    if (!next.has(start)) continue
    const ring: Point[] = []
    let at: number | undefined = start
    while (at !== undefined && next.has(at)) {
      ring.push(places.get(at)!)
      const after: number = next.get(at)!
      next.delete(at)
      at = after
    }
    const clean = tidy(ring)
    if (clean.length > 2 && Math.abs(signedArea(clean)) > 1e-8) rings.push(clean)
  }
  return nested(rings)
}

/** Outer rings with the holes that they contain. */
function nested(rings: Point[][]): Polygon[] {
  const outers = rings.filter((ring) => signedArea(ring) > 0).map((outer): Polygon => ({ outer, holes: [] }))
  for (const hole of rings.filter((ring) => signedArea(ring) < 0)) {
    outers.filter((one) => contains({ outer: one.outer, holes: [] }, hole[0]!, 1e-7))
      .sort((a, b) => signedArea(a.outer) - signedArea(b.outer))[0]?.holes.push(hole)
  }
  return outers
}
