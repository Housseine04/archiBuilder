import { areaQuestion, areaQuestions, isAreaQuestion } from './areas'
import { contradictions } from './contradictions'
import { readFigures } from './figures'
import { missingValues } from './missing'
import { neededSettings, type Needed } from './needed'
import { laterKey } from './open'
import type { Open } from './open'
import type { Id, Project, Question } from './types'

/**
 * What the architect still has to decide, most important first, and last what was put off. Pass the calculated areas to compare the
 * printed ones, and the settings that the building needs to be asked for those that are absent.
 */
export function questions(project: Project, areas?: Map<Id, number | null>, needed: Needed = {}): Question[] {
  return [...openQuestions(project), ...neededSettings(project, needed), ...(areas ? areaQuestions(project, areas) : [])]
    .map(({ question }): Question => (Object.hasOwn(project.settled, laterKey(question.id)) ? { ...question, isLater: true } : question))
    .sort(byEffect)
}

/** A setting can be answered for even before something needs it. */
const ALL: Needed = { groundLevel: [], headroom: [], roomStep: [], areaRule: [], stairsInRooms: [] }

/** One open question with its answers. */
export function openQuestion(project: Project, id: Id): Open | undefined {
  if (isAreaQuestion(id)) return areaQuestion(project, id)
  return [...openQuestions(project), ...neededSettings(project, ALL)].find(({ question }) => question.id === id)
}

function openQuestions(project: Project): Open[] {
  const figures = readFigures(project)
  const values = missingValues(project, figures)
  return [...contradictions(project, figures, values), ...values]
}

function byEffect(a: Question, b: Question): number {
  return Number(a.isLater ?? false) - Number(b.isLater ?? false)
    || a.importance - b.importance || b.concerns.length - a.concerns.length || (a.id < b.id ? -1 : 1)
}
