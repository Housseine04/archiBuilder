import type { Point } from '../core/types'
import { boxesMeet, boxOf, signedArea } from '../plan/polygon'
import { turnOf } from './triangles'

/** Why an outline cannot be used, in French. */
export function faultOf(outline: readonly Point[]): string | undefined {
  if (Math.abs(signedArea(outline)) < 1e-9) return "son contour n'entoure aucune surface"
  return crossesItself(outline) ? 'son contour se croise' : undefined
}

/** Whether two sides of a closed line cross. Sides that only touch do not. */
export function crossesItself(ring: readonly Point[]): boolean {
  const sides = ring.map((from, i) => {
    const to = ring[(i + 1) % ring.length]!
    return { from, to, box: boxOf([from, to]) }
  })
  return sides.some((one, i) => sides.slice(i + 2).some((other) => boxesMeet(one.box, other.box)
    && isBetween(turnOf(one.from, one.to, other.from), turnOf(one.from, one.to, other.to))
    && isBetween(turnOf(other.from, other.to, one.from), turnOf(other.from, other.to, one.to))))
}

/** Whether the ends of a side are really on both sides of a line. In square metres, so that rounding does not count. */
const isBetween = (a: number, b: number) => Math.min(a, b) < -1e-9 && Math.max(a, b) > 1e-9
