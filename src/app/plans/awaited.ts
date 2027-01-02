import type { Project } from '../../core/types'
import { missingFor, missingForSheets } from '../../draw/missing'

/** What the whole set of drawings waits for, one sentence each. Apart from the screens that lead there: a client has none of them. */
export const awaited = ({ storeys, settings }: Pick<Project, 'storeys' | 'settings'>): string[] => [
  ...(Object.keys(storeys).length === 0 ? [STOREY] : []),
  ...missingForSheets(settings), ...missingFor('plan', settings), ...missingFor('section', settings), ...missingFor('elevation', settings),
]
const STOREY = 'Ajoutez un étage : chaque étage a son plan.'
