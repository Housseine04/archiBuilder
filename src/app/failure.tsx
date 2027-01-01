import { Component, useState, type ReactNode } from 'react'

/** What is said of the work of the architect when the app fails, and how to save what this device could not keep. */
export interface Rescue {
  text: string
  save: (() => void) | null
}

interface FailedProps {
  /** Absent when the app did not even start: nothing was changed then. */
  rescue?: (() => Rescue) | undefined
  /** Another way out than trying again. */
  onLeave?: (() => void) | undefined
}

/** Instead of a blank page, when something goes wrong that nothing else catches. */
export function Failed({ rescue, onLeave }: FailedProps) {
  const [isOffline, setIsOffline] = useState(false)
  const { text, save } = rescue?.() ?? { text: 'Une erreur est survenue. Vos projets sont gardés.', save: null }
  function retry() {
    // Without a connection the browser would put its own error page here.
    if (navigator.onLine) location.reload()
    else setIsOffline(true)
  }
  return (
    <div className="loading" role="alert">
      <p>{text}</p>
      {save && <button type="button" className="button is-main" onClick={save}>Enregistrer une copie</button>}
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
