import type { Point } from '../core/types'
import type { Place, Plane } from './types'

export const flatAt = (height: number): Plane => [0, 0, height]

export const heightOn = ([a, b, c]: Plane, [x, y]: Point): number => a * x + b * y + c

/** Null when the three places are on one line in plan. */
export function planeOf([ax, ay, az]: Place, [bx, by, bz]: Place, [cx, cy, cz]: Place): Plane | null {
  const [ux, uy, uz] = [bx - ax, by - ay, bz - az]
  const [vx, vy, vz] = [cx - ax, cy - ay, cz - az]
  const size = ux * vy - uy * vx
  if (Math.abs(size) < 1e-12) return null
  const [a, b] = [(uz * vy - uy * vz) / size, (ux * vz - uz * vx) / size]
  return [a, b, az - a * ax - b * ay]
}
