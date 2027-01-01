import type { LayerRole, Point } from '../../core/types'

/** The size of the picture in its own units. */
export const EAVES = { width: 340, height: 170, edge: 16 }
/** How thick all the layers together are drawn, and the least that the eye finds of one. */
const DEPTH = 62
const THIN = 3

export interface LayerBand {
  role: LayerRole
  /** Four corners, in the units of the picture, y downwards. */
  corners: [Point, Point, Point, Point]
  isWaiting: boolean
}

/**
 * The layers of a roof at its low edge, cut through. `slope` in degrees. A layer whose thickness is not known is as thick as the others are on average.
 * `cut`: upright, or at right angles to the slope.
 */
export function eavesOf(layers: ReadonlyArray<{ role: LayerRole; thickness: number | undefined }>, slope: number, cut: 'plumb' | 'square'): { bands: LayerBand[]; edge: [Point, Point] } {
  const known = layers.flatMap(({ thickness }) => thickness ?? [])
  const usual = known.length > 0 ? known.reduce((sum, one) => sum + one, 0) / known.length : 1
  const wanted = layers.map(({ thickness }) => thickness ?? usual)
  const total = wanted.reduce((sum, one) => sum + one, 0) || 1
  const depths = wanted.map((one) => THIN + ((DEPTH - THIN * wanted.length) * one) / total)

  const turn = (slope * Math.PI) / 180
  const { width, height, edge } = EAVES
  // Along the slope and square to it, downwards.
  const [along, down]: [Point, Point] = [[Math.cos(turn), -Math.sin(turn)], [Math.sin(turn), Math.cos(turn)]]
  const spot = (from: Point, a: number, d: number): Point => [from[0] + along[0] * a + down[0] * d, from[1] + along[1] * a + down[1] * d]
  // The top of the low edge: low enough for the slope to be seen going up.
  const top = height - edge - 20 - (cut === 'plumb' ? DEPTH / Math.cos(turn) : DEPTH * Math.cos(turn))
  // A steep roof leaves the picture at its top: it stands in the middle.
  const start: Point = [Math.max(edge + 20, (width - top / Math.tan(turn)) / 2 - 20), top]
  const far = Math.hypot(width, height) * 1.2
  const startAt = (depth: number) => (cut === 'plumb' ? depth * Math.tan(turn) * -1 : 0)
  let depth = 0
  const bands = layers.map(({ role, thickness }, i): LayerBand => {
    const [top, bottom] = [depth, (depth += depths[i]!)]
    return { role, isWaiting: thickness === undefined, corners: [spot(start, startAt(top), top), spot(start, far, top), spot(start, far, bottom), spot(start, startAt(bottom), bottom)] }
  })
  return { bands, edge: [spot(start, 0, 0), spot(start, startAt(depth), depth)] }
}
