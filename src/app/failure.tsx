import { Component, useState, type ReactNode } from 'react'

interface Escape {
  /** Another way out than trying again. */
  onLeave?: (() => void) | undefined
}

/** Instead of a blank page, when something goes wrong that nothing else catches. */
export function Failed({ onLeave }: Escape) {
  const [isOffline, setIsOffline] = useState(false)
  function retry() {
    // Without a connection the browser would put its own error page here.
    if (navigator.onLine) location.reload()
    else setIsOffline(true)
  }
  return (
    <div className="loading" role="alert">
      <p>Une erreur est survenue. Vos projets sont gardés sur cet appareil.</p>
      <button type="button" className="button" onClick={retry}>Réessayer</button>
      {isOffline && <p>Pas de connexion. Réessayez quand elle sera revenue.</p>}
      {onLeave && <button type="button" className="link" onClick={onLeave}>Voir tous les projets</button>}
    </div>
  )
}

export class Failure extends Component<Escape & { children: ReactNode }, { hasFailed: boolean }> {
  override state = { hasFailed: false }
  static getDerivedStateFromError() {
    return { hasFailed: true }
  }
  override render() {
    return this.state.hasFailed ? <Failed onLeave={this.props.onLeave} /> : this.props.children
  }
}
