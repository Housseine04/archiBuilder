import type { Line } from './model'

type Flat = readonly [number, number]

export const closed = (...points: Flat[]): Line => ({ points, closed: true })
export const open = (...points: Flat[]): Line => ({ points, closed: false })

/** Flat sides in a full turn, so that a curve looks smooth at 1:20. */
const TURN = 48

/** Part of an ellipse, from one angle to another, in degrees. */
export function arc(x: number, y: number, width: number, depth: number, from: number, to: number): Flat[] {
  const steps = Math.max(2, Math.round((Math.abs(to - from) / 360) * TURN))
  return Array.from({ length: steps + 1 }, (_, i): Flat => {
    const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180
    return [x + (width / 2) * Math.cos(angle), y + (depth / 2) * Math.sin(angle)]
  })
}

export const oval = (x: number, y: number, width: number, depth = width): Line => closed(...arc(x, y, width, depth, 0, 360).slice(1))

export function block(x: number, y: number, width: number, depth: number, radius = 0): Line {
  const [a, b, d] = [width / 2, depth / 2, 2 * radius]
  if (!radius) return closed([x - a, y - b], [x + a, y - b], [x + a, y + b], [x - a, y + b])
  return closed(
    ...arc(x + a - radius, y - b + radius, d, d, -90, 0), ...arc(x + a - radius, y + b - radius, d, d, 0, 90),
    ...arc(x - a + radius, y + b - radius, d, d, 90, 180), ...arc(x - a + radius, y - b + radius, d, d, 180, 270))
}

/** The two diagonals of a rectangle. */
export const cross = (x: number, y: number, width: number, depth: number): Line[] => [
  open([x - width / 2, y - depth / 2], [x + width / 2, y + depth / 2]),
  open([x - width / 2, y + depth / 2], [x + width / 2, y - depth / 2]),
]
