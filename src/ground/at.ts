import type { Point } from '../core/types'
import { contains } from '../plan/polygon'
import type { Land } from './land'
import { heightOn } from './plane'
import { landAt } from './surface'
import { lowestAt } from './top'
import type { Terrain } from './types'

/** The height of the ground at a place, at the bottom of what is dug there. Null outside the outline, and where the building or a retaining wall stands. */
export function groundAt({ outline, surface, cuts, walls }: Terrain, at: Point): number | null {
  const land = contains(outline, at) && !walls.some(({ polygon }) => contains(polygon, at)) ? landAt(surface, at) : undefined
  if (land === undefined) return null
  const { last, isBuilt } = lowestAt(land, cuts.filter(({ polygon }) => contains(polygon, at)).map((cut) => ({ cut, low: heightOn(cut.bottom, at) })))
  return isBuilt ? null : last?.low ?? land
}

/** The height of the land at a place, as it was before anything was dug. */
export function heightOfLand({ surface, outline, level, foot }: Pick<Land, 'surface' | 'outline' | 'level' | 'foot'>, at: Point): number {
  return level !== null && !contains(outline, at) ? level : landAt(surface, at) ?? foot.high
}
