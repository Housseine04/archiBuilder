import type { Id } from '../core/types'
import type { Site } from '../online/site'
import type { Kept } from './keep'
import { troubleOf } from './projects/trouble'

/** Where a project is: on this device alone, or online. The same identifier can be in both places. */
export interface Spot {
  where: 'here' | 'online'
  id: Id
}

/** What the app shows first. */
export type Opening = 'sign-in' | 'list' | Spot

interface Known {
  site: Site
  isSignedIn: boolean
  /** The address is that of an invitation, or Claude asks to be let in by someone who is not signed in. */
  isAskedIn: boolean
  all: Iterable<Kept>
  /** The online project that was open last. */
  last: { id: Id; at: number } | null
}

/** The sign-in page where there is one, then the project that was open last, or the list. */
export function openingOf({ site, isSignedIn, isAskedIn, all, last }: Known): Opening {
  if (isAskedIn || (site === 'main' && !isSignedIn)) return 'sign-in'
  const [here] = [...all].filter((kept) => kept.opened > 0 && isListed(kept, site)).sort((a, b) => b.opened - a.opened)
  if (isSignedIn && last && last.at > (here?.opened ?? 0)) return { where: 'online', id: last.id }
  return here ? { where: 'here', id: here.id } : 'list'
}

/** The invented examples are for the test address. Elsewhere only one that the architect changed is still shown, so that no work is hidden. */
export const isListed = ({ example, removed, changed }: Pick<Kept, 'example' | 'removed' | 'changed'>, site: Site): boolean =>
  removed === null && (example === null || site !== 'main' || changed > 0)

/** Everything of the architect that is on this device alone. */
export const keptHere = (all: Iterable<Kept>): Kept[] => [...all].filter((kept) => isListed(kept, 'main'))

/** What can go online: an example stays what it is, and a damaged project would be refused. */
export const canGoOnline = (kept: Kept): boolean => kept.example === null && kept.removed === null && troubleOf(kept) === null

/** What to ask about after a sign-in: nothing twice, unless there is something new. */
export function toBring(all: Iterable<Kept>, staying: readonly Id[]): Kept[] {
  const able = [...all].filter(canGoOnline).sort((a, b) => b.changed - a.changed)
  return able.some(({ id }) => !staying.includes(id)) ? able : []
}
