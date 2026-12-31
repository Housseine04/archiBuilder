import { answerArea, areaQuestions, isAreaQuestion } from './areas'
import { contradictions } from './contradictions'
import { missingValues } from './missing'
import type { Collection, Field, Id, Project, Question } from './types'

/** A question together with what its answer does. */
export interface Open {
  question: Question
  answer(value: number | 'keep'): Outcome
}

export type Outcome =
  | { refused: string }
  | {
      writes: Array<{ in: Collection; id: Id; field: Field; value: number }>
      /** Questions that this answer closes, even if the values still disagree. */
      settle: Id[]
    }

/**
 * What the architect still has to decide, most important first. Pass the calculated areas to compare the printed ones.
 * The settings are not part of it: the app asks for the north, the location and the sheet standards with the start of a project.
 */
export function questions(project: Project, areas?: Map<Id, number | null>): Question[] {
  const open = [...contradictions(project), ...missingValues(project), ...(areas ? areaQuestions(project, areas) : [])]
  return open.map(({ question }) => question).sort(byEffect)
}

export function answerTo(project: Project, id: Id, value: number | 'keep'): Outcome {
  if (isAreaQuestion(id)) return answerArea(project, id, value)
  const open = [...contradictions(project), ...missingValues(project)].find(({ question }) => question.id === id)
  return open ? open.answer(value) : { refused: "Cette question n'existe plus." }
}

function byEffect(a: Question, b: Question): number {
  return a.importance - b.importance || b.concerns.length - a.concerns.length || (a.id < b.id ? -1 : 1)
}
