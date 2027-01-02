import { memo } from '../core/memo'
import { flatten } from '../core/path'
import type { Point, Project } from '../core/types'
import { known } from '../core/values'
import type { Relief as LandRelief } from '../ground'
import { boxOf } from '../plan/polygon'
import { toProject } from './frame'
import type { Extract, Relief } from './types'

/** The heights of the ground in the maps of the surroundings, and who has to be named for them. */
export interface MapHeights extends Pick<Extract, 'id' | 'relief'> {
  credit?: string
}

const kept = memo<Relief, LandRelief>()

/**
 * The relief of the maps for src/ground, above the sea and in the axes of the project: on the land that the architect drew and just around it.
 * The same one comes back until the place, the north or the outline changes. Undefined while she drew none, while the extract is another one or while north is unknown.
 */
export function reliefFor({ id, relief }: Pick<Extract, 'id' | 'relief'>, project: Project): LandRelief | undefined {
  const { around, ground, north: turned } = project.settings
  const north = known(turned)
  if (!around || !ground || around.extract !== id || north === undefined) return undefined
  const { outline } = ground
  return kept(relief, [...around.at, north, JSON.stringify(outline)], () => {
    const { minX, minY, maxX, maxY } = boxOf(flatten(outline, true))
    const wide = relief.step * Math.SQRT2
    return { step: relief.step, points: pointsOf(relief, toProject(around.at, north)).filter(([x, y]) => x >= minX - wide && x <= maxX + wide && y >= minY - wide && y <= maxY + wide) }
  })
}

const pointsOf = ({ reach, step, across, heights }: Relief, place: (at: Point) => Point) =>
  Array.from(heights, (height, i) => [...place([(i % across) * step - reach, Math.floor(i / across) * step - reach]), height] as const)

let beside: MapHeights | null = null

/**
 * The maps that are read beside the open project, or null. Whoever makes its pictures says so once: the 3D, the sections, the façades and
 * the croquis then take the ground from the same relief.
 */
export function keepMaps(maps: MapHeights | null): void {
  beside = maps
}

/** The relief of the maps that were kept, for this project, and the credit to print with it. */
export function mapsFor(project: Project): { relief: LandRelief; credit: string } | undefined {
  const relief = beside ? reliefFor(beside, project) : undefined
  return relief && { relief, credit: beside!.credit ?? '' }
}
