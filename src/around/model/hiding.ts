import type { Spot3 } from '../../view/frame'
import { OWNER, type AroundModel } from '../types'

/** The building that must stay in sight: its middle, and half its diagonal. */
export interface Hero {
  centre: Spot3
  reach: number
}

/** Only the middle part of the building counts, as parts of its reach: to the sides, towards the eye and below its middle. */
const PART = { wide: 0.8, before: 0.5, below: 0.4 }
/** A neighbour may hide this much of the foot of the building, in metres. */
const LEAST = 1

/**
 * Finds what stands between the eye and the building. Each limit of the space between them is a plane: what an edge of a roof
 * has left after all of them hides the building. The numbers are those of `standing` in the model.
 */
export function hiding({ standing, edges, crowns }: Pick<AroundModel, 'standing' | 'edges' | 'crowns'>): (eye: Spot3, hero: Hero) => Set<number> {
  const count = standing.length / OWNER
  const first = new Uint32Array(count).fill(edges.owners.length)
  const last = new Uint32Array(count)
  edges.owners.forEach((owner, i) => {
    first[owner] = Math.min(first[owner]!, i)
    last[owner] = i + 1
  })
  const trees = new Set(crowns.owners)

  return ([ex, ey, ez], { centre: [cx, cy, cz], reach }) => {
    const found = new Set<number>()
    const far = Math.hypot(cx - ex, cy - ey)
    const limit = far - reach * PART.before
    if (limit <= 0) return found
    const [wx, wy] = [(cx - ex) / far, (cy - ey) / far]
    const slope = (reach * PART.wide) / far
    const fall = (cz - reach * PART.below - ez) / limit
    /** How far a place is inside each limit. All of them change evenly along a line. */
    const inside = (x: number, y: number, z: number, more: number) => {
      const along = (x - ex) * wx + (y - ey) * wy
      const aside = (y - ey) * wx - (x - ex) * wy
      return [along, limit - along, along * slope + more - aside, along * slope + more + aside, z - LEAST - ez - along * fall]
    }
    for (let owner = 0; owner < count; owner++) {
      const [x, y, wide, , top] = standing.subarray(owner * OWNER, owner * OWNER + 5) as unknown as [number, number, number, number, number]
      const whole = inside(x, y, top, wide)
      if (trees.has(owner)) {
        if (whole.every((room) => room > 0)) found.add(owner)
        continue
      }
      if (whole[0]! < -wide || whole[1]! < -wide || whole[2]! < 0 || whole[3]! < 0) continue
      for (let i = first[owner]!; i < last[owner]!; i++) {
        const at = (n: number) => edges.ends[i * 6 + n]!
        const [from, to] = [inside(at(0), at(1), at(2), 0), inside(at(3), at(4), at(5), 0)]
        let [start, end] = [0, 1]
        from.forEach((a, n) => {
          const b = to[n]!
          if (a <= 0 && b <= 0) end = -1
          else if (a < 0) start = Math.max(start, a / (a - b))
          else if (b < 0) end = Math.min(end, a / (a - b))
        })
        if (start >= end) continue
        found.add(owner)
        break
      }
    }
    return found
  }
}
