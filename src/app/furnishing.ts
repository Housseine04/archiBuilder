import type { Id } from '../core/types'
import type { Desk } from './desk'

const NOTHING = 'Aucun aménagement connu ne convient à cette pièce. Donnez-lui un nom usuel, ou placez ses meubles un par un.'
const OFFLINE = "L'aménagement ne se charge pas. Vérifiez la connexion, puis réessayez."

/** What knows how rooms are furnished. It comes after the rest of the app. */
export const loadFurnish = () => import('../edit/furnish')

/** Places the furniture that goes with the name of a room, in one step. Gives the reason in French when nothing is placed, or null. */
export async function furnishRoom(desk: Desk, room: Id): Promise<string | null> {
  const made = await loadFurnish().catch(() => null)
  if (!made) return OFFLINE
  const found = made.furnish(desk.state.get().project, room)
  return found ? desk.run(found.label, found.commands) : NOTHING
}
