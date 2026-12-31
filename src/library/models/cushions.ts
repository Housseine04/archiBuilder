import { loft, type Mesh } from '../mesh'
import { rectangle } from '../solids'

/** A seat cushion: straight sides and a full, slightly rounded top. */
export function cushion(width: number, depth: number, height: number, corner = 0.045, steps = 1): Mesh {
  const ring = (inset: number, z: number) => rectangle(width - 2 * inset, depth - 2 * inset, z, Math.max(corner - inset * 0.4, 0.01), steps)
  return loft([ring(0, 0), ring(0, height - 0.045), ring(0.05, height - 0.01), ring(0.13, height)])
}

/** A loose pillow, thin at its seam and full in the middle. */
export function pillow(width: number, depth: number, thickness: number): Mesh {
  const ring = (inset: number, z: number) => rectangle(width - 2 * inset, depth - 2 * inset, z, 0.06, 1)
  const half = thickness / 2
  return loft([[[0, 0, 0]], ring(0.07, half * 0.3), ring(0, half), ring(0.07, half * 1.7), [[0, 0, thickness]]])
}
