import { capital, nounOf } from '../core/french'
import type { Element, Id, Project } from '../core/types'
import { groupBy } from '../core/values'
import { modelOf } from '../library'

/** What an element is called: "Façade sud", "Canapé" for an object of the library, or "Fenêtre". */
export const titleOf = (element: Element): string => element.name || (element.type === 'item' ? modelOf(element.model)?.name : undefined) || capital(nounOf(element).one)

/** Every element by its title, with a number when several on a storey have the same one: "Fenêtre 1", "Fenêtre 2". */
export function titlesOf({ elements }: Project): Map<Id, string> {
  const same = groupBy(Object.values(elements), (element) => `${element.storey} ${titleOf(element)}`)
  return new Map([...same.values()].flatMap((all) => all.map((element, i) => [element.id, all.length > 1 ? `${titleOf(element)} ${i + 1}` : titleOf(element)] as const)))
}
