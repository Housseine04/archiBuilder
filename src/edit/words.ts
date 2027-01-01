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

/** What is said of a hole that is chosen: through a floor it is the place of a stair. */
export const holeWords = (type: Element['type'] | undefined) => (type === 'footing'
  ? { remove: 'Supprimer le trou', isChosen: 'Le trou est choisi : « Supprimer » ne retire que lui.', choose: 'touchez un trou pour le choisir' }
  : { remove: 'Supprimer la trémie', isChosen: "La trémie est choisie : « Supprimer » ne retire qu'elle.", choose: 'touchez une trémie pour la choisir' })
