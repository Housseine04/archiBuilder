import { capital, elementNames } from '../core/french'
import type { Element, Id, Project } from '../core/types'
import { removedOf } from '../core/replaced'
import { byId, find } from '../core/values'
import { analyse } from '../project'
import { isProposed } from './project'
import type { LeftOut } from './unknown'

/** What a drawing shows, to know which questions concern it. */
export interface Shown {
  elements: ReadonlySet<Id>
  storeys: ReadonlySet<Id>
  /** Null: every level counts, as in a section or a façade. */
  levels: ReadonlySet<Id> | null
}

/** Everything printed beside a drawing so that nobody takes it for a final one: open questions, values to confirm, parts left out. */
export function notesFor(project: Project, { elements, storeys, levels }: Shown, leftOut: readonly LeftOut[] = []): string[] {
  const questions = analyse(project).questions.filter(({ concerns }) => concerns.some(({ in: collection, id }) => {
    if (collection === 'elements') return elements.has(id)
    if (collection === 'storeys') return storeys.has(id)
    return collection === 'levels' || collection === 'dimensions' ? levels === null || levels.has(id) : false
  }))
  const named = (ids: Iterable<Id>) => [...ids].flatMap((id) => find(project.elements, id) ?? []).sort(byId)
  const proposed = named(elements).filter((element) => isProposed(project, element))
  return [
    ...questions.map(({ text }) => text),
    ...sentence(project, 'Non dessiné, car une valeur manque', named(leftOut.filter(({ reason }) => reason === undefined).map(({ id }) => id))),
    ...leftOut.flatMap(({ reason }) => reason ?? []),
    ...sentence(project, 'Valeurs proposées, à confirmer', proposed),
    ...sentence(project, 'Supprimé par Claude, à confirmer', removedOf(project).filter(({ storey }) => storeys.has(storey)).sort(byId)),
  ]
}

const sentence = (project: Project, start: string, elements: Element[]): string[] =>
  elements.length > 0 ? [capital(`${start} : ${elementNames(project, elements)}.`)] : []
