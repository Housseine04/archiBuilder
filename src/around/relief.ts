import { memo } from '../core/memo'
import { flatten } from '../core/path'
import type { Point, Project } from '../core/types'
import { known } from '../core/values'
import type { Relief as LandRelief } from '../ground'
import { boxOf } from '../plan/polygon'
import { toProject } from './frame'
import type { Extract, Relief } from './types'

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
