import { Component, useState, type ReactNode } from 'react'
import { MISSING, MissingPart } from './missing'
import type { StageState } from './stage'

/** What is said of the work of the architect when the app fails, and how to save what this device could not keep. */
export interface Rescue {
  text: string
  save: (() => void) | null
}

interface FailedProps {
  why?: unknown
  /** Absent when the app did not even start: nothing was changed then. */
  rescue?: (() => Rescue) | undefined
  /** Another way out than trying again. */
  onLeave?: (() => void) | undefined
}

/** Instead of a blank page, when something goes wrong that nothing else catches. */
export function Failed({ why, rescue, onLeave }: FailedProps) {
  const [isOffline, setIsOffline] = useState(false)
  const { text, save } = rescue?.() ?? { text: 'Une erreur est survenue. Vos projets sont gardés.', save: null }
  const words = why instanceof MissingPart && !save ? `${MISSING} Vos projets sont gardés.` : text
  function retry() {
    // Without a connection the browser would put its own error page here.
    if (navigator.onLine) location.reload()
    else setIsOffline(true)
  }
  return (
    <div className="loading" role="alert">
      <p>{words}</p>
      {save && <button type="button" className="button is-main" onClick={save}>Enregistrer une copie</button>}
      <button type="button" className="button" onClick={retry}>Réessayer</button>
      {isOffline && <p>Pas de connexion. Réessayez quand elle sera revenue.</p>}
      {onLeave && <button type="button" className="link" onClick={onLeave}>Voir tous les projets</button>}
    </div>
  )
}

/** In place of the building. */
export function NoPicture({ picture, onRetry }: { picture: StageState['picture']; onRetry(): void }) {
  if (picture === 'waiting' || picture === 'shown') return null
  return (
    <div className="loading" role="alert">
      <p>{picture === 'missing' ? MISSING : "La 3D ne peut pas s'afficher dans ce navigateur."}</p>
      <button type="button" className="button" onClick={onRetry}>Réessayer</button>
    </div>
  )
}

export class Failure extends Component<Omit<FailedProps, 'why'> & { children: ReactNode }, { failed: { why: unknown } | null }> {
  override state: { failed: { why: unknown } | null } = { failed: null }
  static getDerivedStateFromError(why: unknown) {
    return { failed: { why } }
  }
  override render() {
    const { children, ...props } = this.props
    const { failed } = this.state
    return failed ? <Failed {...props} {...failed} /> : children
  }
}
