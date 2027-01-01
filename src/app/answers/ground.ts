import type { Field, Project, Question } from '../../core/types'
import type { GroundQuestion } from '../../ground'

/**
 * The questions of the core with those of the reading of the ground. The same value has the same identifier in both, and the core also knows
 * what was found for it: only what the core does not ask is added, such as the height of level 0,00 above the sea when a map gives the relief.
 */
export function withGround(project: Project, questions: readonly Question[], asked: readonly GroundQuestion[]): Question[] {
  const isKnown = ({ id }: GroundQuestion) => questions.some((question) => question.id === id || question.id.startsWith(`${id}#`))
  return [...questions, ...asked.filter((one) => !isKnown(one)).flatMap((one): Question[] => {
    const setting = placeOf(project, one)
    return setting ? [{ id: one.id, kind: 'missing', importance: 2, text: one.text, candidates: one.candidates, concerns: [], setting }] : []
  })]
}

/** Where the answer goes. A dig has none here: what it still misses follows a common value or a level, which the core asks for. */
function placeOf({ settings: { around, ground } }: Project, { in: place }: GroundQuestion): Field | undefined {
  if (place === 'zero') return around ? ['around', 'zero'] : ['ground', 'zero']
  if (!('mark' in place)) return undefined
  const mark = ground?.marks.findIndex(({ id }) => id === place.mark) ?? -1
  return mark === -1 ? undefined : ['ground', 'marks', mark, place.field, 'value']
}
