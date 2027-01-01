import type { Point } from '../core/types'
import { contains } from '../plan/polygon'
import { heightOn } from './plane'
import { landAt } from './surface'
import { lowestAt } from './top'
import type { Land, Terrain } from './types'

/** The height of the ground at a place, at the bottom of what is dug there. Null outside the outline, and where the building or a retaining wall stands. */
export const groundAt = ({ outline, surface, ...made }: Terrain, at: Point): number | null => dugAt(contains(outline, at) ? landAt(surface, at) : undefined, made, at)

/** The same where the height of the land is known. */
export function dugAt(land: number | undefined, { cuts, walls }: Pick<Terrain, 'cuts' | 'walls'>, at: Point): number | null {
  if (land === undefined || walls.some(({ polygon }) => contains(polygon, at))) return null
  const { last, isBuilt } = lowestAt(land, cuts.filter(({ polygon }) => contains(polygon, at)).map((cut) => ({ cut, low: heightOn(cut.bottom, at) })))
  return isBuilt ? null : last?.low ?? land
}

/** The height of the land at a place, as it was before anything was dug. */
export function heightOfLand({ surface, outline, level, foot }: Pick<Land, 'surface' | 'outline' | 'level' | 'foot'>, at: Point): number {
  return level !== null && !contains(outline, at) ? level : landAt(surface, at) ?? foot.high
}
