import type { Project } from '../core/types'
import { polygonOf } from '../plan/rooms'
import { buildingCuts } from './building'
import { readDig } from './digs'
import { readMarks } from './marks'
import { highestOf, surfaceThrough } from './surface'
import type { Ground, GroundReading, Sea } from './types'

/** The ground around and under the building of a project, as far as the given heights allow. */
export function readGround(project: Project, ground: Ground, sea: Sea): GroundReading {
  const { places, lines, questions, contradictions } = readMarks(ground, sea)
  const outline = polygonOf(ground.outline)
  const problems = [
    ...contradictions,
    ...(outline ? [] : ["Le terrain n'est pas dessiné : son contour n'entoure aucune surface."]),
    ...(places.length === 0 && questions.length === 0 ? ["Le terrain n'est pas dessiné : aucune hauteur n'en est donnée."] : []),
  ]
  const surface = problems.length === 0 && places.length > 0 ? surfaceThrough(places, lines, outline!) : null
  // Without the land, the values that a dig misses are still asked.
  const sky = surface ? highestOf(surface) + 1 : 0
  const digs = ground.digs.map((dig) => readDig(project, dig, sky))
  return {
    terrain: surface && {
      outline: outline!, surface, walls: digs.flatMap(({ walls }) => walls),
      cuts: [...digs.flatMap(({ cuts }) => cuts), ...buildingCuts(project, sky - 1)],
    },
    questions: [...questions, ...digs.flatMap((dig) => dig.questions)],
    problems: [...problems, ...digs.flatMap((dig) => dig.problems)],
  }
}
