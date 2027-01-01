import { Component, useState, type ReactNode } from 'react'
import { unkeptOf } from './keeping'
import { saveCopy } from './projects/actions'
import type { Shelf } from './shelf'

interface FailedProps {
  /** Absent when the app did not even start: nothing was changed then. */
  shelf?: Shelf | undefined
  /** Another way out than trying again. */
  onLeave?: (() => void) | undefined
}

/** Instead of a blank page, when something goes wrong that nothing else catches. */
export function Failed({ shelf, onLeave }: FailedProps) {
  const [isOffline, setIsOffline] = useState(false)
  const unkept = shelf ? unkeptOf(shelf.state.get()) : []
  function retry() {
    // Without a connection the browser would put its own error page here.
    if (navigator.onLine) location.reload()
    else setIsOffline(true)
  }
  return (
    <div className="loading" role="alert">
      <p>{unkept.length === 0
        ? `Une erreur est survenue.${shelf?.isRead === false ? '' : ' Vos projets sont gardés sur cet appareil.'}`
        : "Une erreur est survenue, et vos derniers changements ne sont pas gardés sur cet appareil. Enregistrez une copie avant de réessayer."}</p>
      {unkept.length > 0 && <button type="button" className="button is-main" onClick={() => void saveCopy(shelf!, ...unkept)}>Enregistrer une copie</button>}
      <button type="button" className="button" onClick={retry}>Réessayer</button>
      {isOffline && <p>Pas de connexion. Réessayez quand elle sera revenue.</p>}
      {onLeave && <button type="button" className="link" onClick={onLeave}>Voir tous les projets</button>}
    </div>
  )
}

export class Failure extends Component<FailedProps & { children: ReactNode }, { hasFailed: boolean }> {
  override state = { hasFailed: false }
  static getDerivedStateFromError() {
    return { hasFailed: true }
  }
  override render() {
    const { children, ...props } = this.props
    return this.state.hasFailed ? <Failed {...props} /> : children
  }
}
