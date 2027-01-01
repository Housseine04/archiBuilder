import { heightOfLand } from '../../ground/at'
import { contains } from '../../plan/polygon'
import type { AroundModel } from '../types'

/** The height of the ground at a place of the project, from level 0.00: of the land that the architect drew, then of the maps. */
export function groundUnder({ ground: { place: [a, b, c, d, e, f] }, levels: { across, heights }, land }: Pick<AroundModel, 'ground' | 'levels' | 'land'>, x: number, y: number): number {
  if (land && contains(land.outline, [x, y])) return heightOfLand(land, [x, y])
  const [u, v] = [a * x + b * y + c, d * x + e * y + f].map((share) => Math.min(Math.max(share, 0), 0.999999) * (across - 1)) as [number, number]
  const [column, row] = [Math.floor(u), Math.floor(v)]
  const at = row * across + column
  const mix = (low: number, high: number, share: number) => low + (high - low) * share
  return mix(mix(heights[at]!, heights[at + 1]!, u - column), mix(heights[at + across]!, heights[at + across + 1]!, u - column), v - row)
}
