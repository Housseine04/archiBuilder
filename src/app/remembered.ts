import type { Id } from '../core/types'
import type { Site } from '../online/site'
import type { StartDraft } from './projects/start'

/** Small things that this device remembers between two openings. Losing them costs a touch, and no work. */
interface Remembered {
  site: Site
  /** The online project that was open last, and when. Those of this device say it themselves. */
  last: { id: Id; at: number }
  /** When the app was opened the last time, by the clock of this device. */
  opening: number
  /** The projects that the architect left on this device when asked which ones go online. */
  staying: readonly Id[]
  /** Recovery codes were asked for here, and nobody said that they were kept. They are shown once: a page that closed too early loses them. */
  codes: 'unseen'
  /** The answers of a new project that was not created yet. Its number goes up when they are kept in another way. */
  'start-1': { draft: StartDraft; earlier: Id | null }
}

const keyOf = (name: string) => `archibuilder-${name}`

export function recall<K extends keyof Remembered>(name: K): Remembered[K] | null {
  try {
    return JSON.parse(localStorage.getItem(keyOf(name)) ?? 'null') as Remembered[K] | null
  } catch {
    return null
  }
}

export function remember<K extends keyof Remembered>(name: K, value: Remembered[K] | null): void {
  try {
    if (value === null) localStorage.removeItem(keyOf(name))
    else localStorage.setItem(keyOf(name), JSON.stringify(value))
  } catch { /* A private window keeps nothing. */ }
}
