import { memo } from '../core/memo'
import { flatten } from '../core/path'
import type { Point, Project } from '../core/types'
import { known } from '../core/values'
import type { Relief as LandRelief } from '../ground'
import { boxOf } from '../plan/polygon'
import { footprintOf } from './building'
import { toProject } from './frame'
import type { Extract, Relief } from './types'

/** How far beside the building the drawings show the land while the architect has not drawn it, in metres. */
const BESIDE = 30

const kept = memo<Relief, LandRelief>()

/**
 * The relief of the maps for src/ground, above the sea and in the axes of the project: on the land that the architect drew and just around it.
 * The same one comes back until the place, the north or the outline changes. Undefined while the extract is another one or north is unknown.
 */
export function reliefFor({ id, relief }: Pick<Extract, 'id' | 'relief'>, project: Project): LandRelief | undefined {
  const { around, ground, north: turned } = project.settings
  const north = known(turned)
  if (!around || around.extract !== id || north === undefined) return undefined
  const outline = ground?.outline
  return kept(relief, [...around.at, north, outline ? JSON.stringify(outline) : project.elements], () => {
    const places = outline ? flatten(outline, true) : footprintOf(project).flatMap(({ outer }) => outer)
    const { minX, minY, maxX, maxY } = boxOf(places.length > 0 ? places : [[0, 0]])
    const wide = outline ? relief.step * Math.SQRT2 : BESIDE
    return { step: relief.step, points: pointsOf(relief, toProject(around.at, north)).filter(([x, y]) => x >= minX - wide && x <= maxX + wide && y >= minY - wide && y <= maxY + wide) }
  })
}

const pointsOf = ({ reach, step, across, heights }: Relief, place: (at: Point) => Point) =>
  Array.from(heights, (height, i) => [...place([(i % across) * step - reach, Math.floor(i / across) * step - reach]), height] as const)
