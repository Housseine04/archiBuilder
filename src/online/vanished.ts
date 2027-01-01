import { capital, collectionNoun, nounOf, quoted, the, type Noun } from '../core/french'
import { COLLECTIONS } from '../core/links'
import type { Element, Id, Project } from '../core/types'

/** What another screen took away while this one was working on it, by its name: what the architect would call it. */
export type Vanished = Map<Id, string>

/** Notes what was there before and is no longer. */
export function noteVanished(vanished: Vanished, before: Project, now: Project): void {
  for (const collection of COLLECTIONS) {
    if (before[collection] === now[collection]) continue
    for (const [id, entry] of Object.entries(before[collection] as Record<Id, { name?: string }>)) {
      if (id in now[collection]) continue
      const word = collection === 'elements' ? nounOf(entry as Element) : collectionNoun(collection)
      vanished.set(id, `${entry.name ? `${the(word)} ${quoted(entry.name)}` : `${these(word)} ${word.one}`} a été ${word.feminine ? 'supprimée' : 'supprimé'} entre-temps.`)
    }
  }
}

/** The reason of the core speaks of what is not there by an identifier, which says nothing to the architect. */
export function reasonAfter(vanished: Vanished, reason: string): string {
  const [, found] = [...vanished].find(([id]) => reason.includes(quoted(id))) ?? []
  return found === undefined ? reason : capital(found)
}

const these = ({ one, feminine }: Noun) => (feminine ? 'cette' : /^[aeiouéè]/i.test(one) ? 'cet' : 'ce')
