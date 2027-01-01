import type { Id } from '../../core/types'
import type { StartDraft } from './start'

/** The answers of a new project that was not created yet. They wait on this device for the next time. */
export interface Begun {
  draft: StartDraft
  earlier: Id | null
}

/** Its number goes up when the answers are kept in another way. */
const KEY = 'archibuilder-start-1'

export function recallStart(): Begun | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Begun | null
  } catch {
    return null
  }
}

export function rememberStart(begun: Begun | null): void {
  try {
    if (begun) localStorage.setItem(KEY, JSON.stringify(begun))
    else localStorage.removeItem(KEY)
  } catch { /* A private window keeps nothing. */ }
}
