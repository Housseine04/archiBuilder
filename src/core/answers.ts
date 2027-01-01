import { apply } from './apply'
import { elementContent } from './content'
import { sizesOf } from './opening'
import { openQuestion, questions } from './questions'
import type { Command, Element, Id, Project, Question } from './types'
import { known } from './values'

/** What one answer does, to be seen before it is accepted. */
export interface Preview {
  /** In French: the value, where it comes from, and what moves by how much. */
  label: string
  /** The whole answer. Applied alone, it is one step to undo. */
  command: Extract<Command, { do: 'answer' }>
  /** The levels that move, and the elements that do not look the same afterwards: also those that stand on these levels. */
  changes: Id[]
  /** Questions that were not open before: written figures that the building follows today, and would no longer follow. */
  raises: Question[]
  /** The building once this is accepted. The same one when the answer is refused. */
  after: Project
  /** Why it cannot be accepted, in French. */
  problem?: string
}

/**
 * Every answer that a question offers, or those that give it a value that the architect typed. The project stays as it is.
 * `asked` lists all that is asked of a project: with the one of `analyse`, `raises` also has the settings and the areas that a building needs.
 */
export function answersTo(project: Project, question: Id, value?: number, asked: (project: Project) => Question[] = (one) => questions(one)): Preview[] {
  const open = openQuestion(project, question)
  const before = new Set(asked(project).map(({ id }) => id))
  const values = value === undefined ? [...new Set(open?.question.candidates.map((candidate) => candidate.value))] : [value]
  return values.flatMap((one) => (open?.options(one) ?? []).map(({ label, moves }, way, all): Preview => {
    const command = { do: 'answer' as const, question, value: one, ...(moves && { moves }), ...(all.length > 1 && { way }) }
    const result = apply(project, [command], 'architect')
    if (!result.ok) return { label, command, changes: [], raises: [], after: project, problem: result.reason }
    const raises = asked(result.project).filter(({ id }) => !before.has(id))
    return { label, command, after: result.project, changes: changesBetween(project, result.project), raises }
  }))
}

function changesBetween(before: Project, after: Project): Id[] {
  const contentIn = (project: Project, element: Element) => JSON.stringify([element.type === 'opening' && sizesOf(project, element), elementContent(project, element)])
  return [
    ...Object.values(after.levels).filter(({ id, elevation }) => known(elevation) !== known(before.levels[id]?.elevation)).map(({ id }) => id),
    ...Object.values(after.elements).filter((element) => contentIn(after, element) !== contentIn(before, before.elements[element.id]!)).map(({ id }) => id),
  ]
}
