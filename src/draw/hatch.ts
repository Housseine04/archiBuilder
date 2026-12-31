import type { Point } from '../core/types'
import type { Polygon } from '../plan'
import { partsOf, ringsOf } from './region'

/** Distance between two turns of the insulation sign, compared with the thickness it fills. */
const STEP = 0.55
/** On paper, in millimetres: the sign stays readable in thick layers, and is left out where it would be a blot. */
const LARGEST_STEP = 2
const THINNEST = 0.7
/** Longer than any sheet, to find where a line leaves a shape. */
const FAR = 5000

interface Side {
  at: Point
  /** Length 1. The shape is on the left. */
  direction: Point
  length: number
}

/** The zigzag of an insulation layer, from one face to the other. Everything is on paper, in millimetres. */
export function insulation(layer: Polygon): Point[][] {
  const pairs = facingSides(layer).sort((a, b) => a.thickness - b.thickness)
  const filled: Polygon[] = []
  return pairs.flatMap(({ side: { at, direction: [dx, dy] }, thickness, from, to }) => {
    if (thickness < THINNEST) return []
    const place = (along: number, across: number): Point => [at[0] + dx * along - dy * across, at[1] + dy * along + dx * across]
    const middle = thickness / 2
    const whole = partsOf([place(from - FAR, middle), place(from, middle), place(to, middle), place(to + FAR, middle)], [layer], 'inside')
    return partsOfAll(whole, filled).flatMap((part) => {
      const along = ([x, y]: Point) => (x - at[0]) * dx + (y - at[1]) * dy
      const [start, end] = [along(part[0]!), along(part.at(-1)!)]
      if (end <= from || start >= to || end - start < thickness) return []
      filled.push({ outer: [place(start, 0), place(end, 0), place(end, thickness), place(start, thickness)], holes: [] })
      const count = Math.max(2, Math.round((end - start) / Math.min(LARGEST_STEP, thickness * STEP)))
      return [Array.from({ length: count + 1 }, (_, i) => place(start + ((end - start) * i) / count, i % 2 === 0 ? 0 : thickness))]
    })
  })
}

const partsOfAll = (lines: Point[][], taken: Polygon[]) => lines.flatMap((points) => partsOf(points, taken, 'outside'))

/** Pairs of parallel sides that look at each other, with the stretch where both are present. */
function facingSides(layer: Polygon): { side: Side; thickness: number; from: number; to: number }[] {
  const sides = ringsOf(layer).flatMap((ring) => ring.flatMap((at, i): Side[] => {
    const next = ring[(i + 1) % ring.length]!
    const length = Math.hypot(next[0] - at[0], next[1] - at[1])
    return length > 0 ? [{ at, direction: [(next[0] - at[0]) / length, (next[1] - at[1]) / length], length }] : []
  }))
  return sides.flatMap((side, i) => sides.slice(i + 1).flatMap((other) => {
    const [dx, dy] = side.direction
    if (dx * other.direction[0] + dy * other.direction[1] > -0.99999) return []
    const [x, y] = [other.at[0] - side.at[0], other.at[1] - side.at[1]]
    const thickness = dx * y - dy * x
    const [from, to] = [Math.max(0, x * dx + y * dy - other.length), Math.min(side.length, x * dx + y * dy)]
    return thickness > 0 && to - from > thickness / 2 ? [{ side, thickness, from, to }] : []
  }))
}
