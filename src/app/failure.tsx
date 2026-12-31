import { Component, useState, type ReactNode } from 'react'

interface Escape {
  /** Forgets what is kept on the device. */
  onReset(): Promise<void>
}

/** Instead of a blank page, when something goes wrong that nothing else catches. */
export function Failed({ onReset }: Escape) {
  const [isOffline, setIsOffline] = useState(false)
  /** Without a connection the browser would put its own error page here. */
  function canReload(): boolean {
    setIsOffline(!navigator.onLine)
    return navigator.onLine
  }
  function retry() {
    if (canReload()) location.reload()
  }
  function reset() {
    if (canReload() && confirm("Effacer vos changements et revenir à l'exemple d'origine ?")) void onReset().finally(() => location.reload())
  }
  return (
    <div className="loading" role="alert">
      <p>Une erreur est survenue. Vos changements sont gardés sur cet appareil.</p>
      <button type="button" className="button" onClick={retry}>Réessayer</button>
      {isOffline && <p>Pas de connexion. Réessayez quand elle sera revenue.</p>}
      <button type="button" className="link" onClick={reset}>Revenir à l'exemple d'origine</button>
    </div>
  )
}

export class Failure extends Component<Escape & { children: ReactNode }, { hasFailed: boolean }> {
  override state = { hasFailed: false }
  static getDerivedStateFromError() {
    return { hasFailed: true }
  }
  override render() {
    return this.state.hasFailed ? <Failed onReset={this.props.onReset} /> : this.props.children
  }
}
