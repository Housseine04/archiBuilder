import { memo } from '../core/memo'
import { flatten } from '../core/path'
import type { Project } from '../core/types'
import { known } from '../core/values'
import { polygonOf } from '../plan/rooms'
import { buildingCuts } from './building'
import { readDig } from './digs'
import { readMarks } from './marks'
import { faultOf } from './rings'
import { highestOf, surfaceThrough } from './surface'
import type { Ground, GroundReading, Sea } from './types'

interface Land extends Pick<GroundReading, 'questions' | 'problems'> {
  terrain: Pick<NonNullable<GroundReading['terrain']>, 'outline' | 'surface'> | null
}

const keptLand = memo<Ground['marks'], Land>()

/**
 * The ground around and under the building of a project, as far as the given heights allow. The land is worked out again only when
 * the marks, the outline, the height of level 0,00 or the relief are others.
 */
export function readGround(project: Project, ground: Ground, sea: Sea): GroundReading {
  const land = landFrom(ground, sea)
  // Without the land, the values that a dig misses are still asked.
  const sky = land.terrain ? highestOf(land.terrain.surface) + 1 : 0
  const digs = ground.digs.map((dig) => readDig(project, dig, sky))
  const building = buildingCuts(project, sky - 1)
  return {
    terrain: land.terrain && { ...land.terrain, walls: digs.flatMap(({ walls }) => walls), cuts: [...digs.flatMap(({ cuts }) => cuts), ...building.cuts] },
    questions: [...land.questions, ...digs.flatMap((dig) => dig.questions)],
    problems: [...land.problems, ...digs.flatMap((dig) => dig.problems)],
    incomplete: land.terrain ? building.incomplete : [],
  }
}

/** The land of the given heights, before anything is dug or built in it. */
export const landFrom = (ground: Ground, sea: Sea): Land => keptLand(ground.marks, [ground.outline, known(sea.zero), sea.relief], () => readLand(ground, sea))

function readLand(ground: Ground, sea: Sea): Land {
  const { places, lines, questions, contradictions, left } = readMarks(ground, sea)
  const fault = faultOf(flatten(ground.outline, true))
  const problems = [
    ...contradictions,
    ...(fault ? [`Le terrain n'est pas dessiné : ${fault}.`] : []),
    ...(places.length === 0 && questions.length === 0 ? ["Le terrain n'est pas dessiné : aucune hauteur n'en est donnée."] : []),
  ]
  const outline = polygonOf(ground.outline)
  const isDrawn = problems.length === 0 && places.length > 0
  return { terrain: isDrawn ? { outline: outline!, surface: surfaceThrough(places, lines, outline!) } : null, questions, problems: [...problems, ...left] }
}
