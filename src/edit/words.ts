import { nounOf, the } from '../core/french'
import type { Element, Id, Project } from '../core/types'
import { find } from '../core/values'

/** "le mur", "la fenêtre", "la coupe", or "3 éléments", for the steps that can be undone. */
export function namesOf(project: Project, ids: readonly Id[]): string {
  const [only] = ids
  if (only === undefined || ids.length > 1) return `${ids.length} éléments`
  const element = find(project.elements, only)
  return element ? theElement(element) : 'la coupe'
}

export const theElement = (element: Element): string => the(nounOf(element))
