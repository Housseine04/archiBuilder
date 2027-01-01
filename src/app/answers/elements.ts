import { holderOf } from '../../core/ends'
import type { Id, Project, Question } from '../../core/types'
import { find } from '../../core/values'
import { followers } from '../sharing'

/** The elements that a question names, or those between which its written lengths run. */
export function namedIn(project: Project, { concerns }: Question): Id[] {
  const ids = concerns.flatMap(({ in: collection, id }) => {
    if (collection === 'elements') return [id]
    const measures = collection === 'dimensions' ? find(project.dimensions, id)?.measures : undefined
    const tie = measures && 'between' in measures ? measures.between : undefined
    return tie ? [tie.from, tie.to].flatMap((bound) => (bound.kind === 'level' ? [] : [holderOf(bound)])) : []
  })
  return [...new Set(ids)].filter((id) => find(project.elements, id))
}

/** What to look at for a question: its elements, or else those that stand on its levels or are made with its compositions. */
export function toShow(project: Project, question: Question): Id[] {
  const named = namedIn(project, question)
  if (named.length > 0) return named
  return [...new Set(question.concerns.flatMap(({ in: collection, id }) =>
    (collection === 'levels' || collection === 'globals' || collection === 'assemblies' ? followers(project, collection, id).map((element) => element.id) : [])))]
}
