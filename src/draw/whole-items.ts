import type { Id } from '../core/types'
import { groupBy } from '../core/values'
import type { Body } from './faces'

/** A piece of furniture that the plane of a section goes through is shown whole, as if it stood just behind the plane. */
export function wholeItems(bodies: readonly Body[]): Body[] {
  const reach = new Map<Id, readonly [nearest: number, farthest: number]>()
  for (const [shape, parts] of groupBy(bodies.filter(({ look }) => look.type === 'item'), (body) => body.shape)) {
    let [nearest, farthest] = [Infinity, -Infinity]
    for (const { points } of parts) {
      for (let i = 2; i < points.length; i += 3) {
        nearest = Math.min(nearest, points[i]!)
        farthest = Math.max(farthest, points[i]!)
      }
    }
    if (nearest < 0 && farthest > 0) reach.set(shape, [nearest, farthest])
  }
  return bodies.map((body) => {
    const found = reach.get(body.shape)
    if (!found) return body
    const [nearest, farthest] = found
    // Its back stays where it is, unless it would become too flat to tell what is in front of what.
    const flattened = Math.max(farthest, (farthest - nearest) / 2) / (farthest - nearest)
    return { ...body, flattened, points: body.points.map((value, i) => (i % 3 === 2 ? (value - nearest) * flattened : value)) }
  })
}
