import type { Project } from '../core/types'

export interface FirstStep {
  text: string
  action: string
  /** Where the architect does it. */
  on: 'storeys' | 'draft' | 'questions'
}

/** What to do first in a project of which nothing has a volume yet. */
export function firstStep({ storeys, elements }: Project): FirstStep {
  if (Object.keys(storeys).length === 0) return { text: 'Un bâtiment commence par ses étages.', action: 'Ajouter un étage', on: 'storeys' }
  // A room has no volume of its own.
  if (Object.values(elements).every(({ type }) => type === 'room')) return { text: 'La maquette se monte avec ce que vous dessinez. Commencez par les murs extérieurs, ou par vos feuilles.', action: 'Dessiner les murs', on: 'draft' }
  return { text: 'Ce qui est dessiné attend encore une hauteur ou une épaisseur.', action: 'Voir les questions', on: 'questions' }
}
