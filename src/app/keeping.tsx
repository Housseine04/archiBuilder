import type { Rescue } from './failure'
import type { Kept } from './keep'
import { typeset } from './number'
import { saveCopy } from './projects/actions'
import { troubleOf } from './projects/trouble'
import type { Shelf, ShelfState } from './shelf'
import { useStore } from './store'

/** What the architect has to know while something is not kept, or null. */
export function keepingText({ keeping, unkept }: Pick<ShelfState, 'keeping' | 'unkept'>, isRead: boolean): string | null {
  if (keeping === 'kept') return null
  if (keeping === 'overtaken') return 'Projet modifié dans un autre onglet : votre dernier changement est à refaire.'
  if (keeping === 'outdated') return unkept.length > 0
    ? 'archiBuilder a été mis à jour. Vos derniers changements ne sont pas gardés : enregistrez une copie, puis rechargez la page.'
    : 'archiBuilder a été mis à jour. Rechargez la page pour continuer.'
  return isRead
    ? "Cet appareil n'a pas pu garder vos derniers changements, et essaie encore. Enregistrez une copie pour ne rien perdre."
    : "Vos changements ne sont pas gardés sur cet appareil. Enregistrez une copie avant de fermer la page."
}

/** What of it can go in a file. */
export const unkeptOf = ({ all, unkept }: ShelfState): Kept[] =>
  unkept.flatMap((id) => all.get(id) ?? []).filter((kept) => kept.removed === null && troubleOf(kept) === null)

export function rescueOf(shelf: Shelf): Rescue {
  const unkept = unkeptOf(shelf.state.get())
  return unkept.length > 0
    ? { text: 'Une erreur est survenue, et vos derniers changements ne sont pas gardés sur cet appareil. Enregistrez une copie avant de réessayer.', save: () => void saveCopy(shelf, ...unkept) }
    : { text: `Une erreur est survenue.${shelf.isRead ? ' Vos projets sont gardés.' : ''}`, save: null }
}

const isLosing = ({ keeping, unkept }: ShelfState) => keeping === 'refused' || unkept.length > 0

/** Nothing is lost by leaving the page without thinking of it. */
export function holdPage(shelf: Shelf) {
  // What is typed in a field is given as when one leaves the field: the iPad can close a hidden page without a word.
  const give = () => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur() }
  window.addEventListener('pagehide', give)
  document.addEventListener('visibilitychange', () => { if (document.hidden) give() })
  window.addEventListener('beforeunload', (event) => { if (isLosing(shelf.state.get())) event.preventDefault() })
}

/** Stands above the app and above the list, and pushes them down. */
export function KeepingLine({ shelf }: { shelf: Shelf }) {
  const state = useStore(shelf.state, (now) => now)
  const text = keepingText(state, shelf.isRead)
  const unkept = unkeptOf(state)
  return text && (
    <div className="keeping-line" role="alert">
      <p>{typeset(text)}</p>
      {unkept.length > 0 && <button type="button" className="button" onClick={() => void saveCopy(shelf, ...unkept)}>{unkept.length === 1 ? 'Enregistrer une copie' : `Enregistrer ${unkept.length} copies`}</button>}
      {state.keeping === 'outdated' && <button type="button" className="button" onClick={() => location.reload()}>Recharger la page</button>}
    </div>
  )
}
