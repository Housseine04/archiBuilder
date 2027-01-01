import { ATTEMPTS } from '../limits'
import { Refusal } from '../refusal'

/** More places than an architect ever signs in from. Beyond that, the count starts again rather than filling the memory. */
const PLACES = 5000

/**
 * Wrong attempts, by place and by way of signing in. The pause is short and holds for that place only, so nobody can lock the architect out.
 * Kept in memory: an address is never written down, and a stranger cannot use up what may be written in a day.
 */
export function createAttempts(now: () => number) {
  const wrong = new Map<string, { count: number; since: number }>()
  const current = (key: string) => {
    const found = wrong.get(key)
    return found && now() - found.since < ATTEMPTS.pause ? found : undefined
  }
  return {
    /** Does the work unless there were too many wrong attempts. One that succeeds starts the count again. */
    async count<T>(key: string, work: () => Promise<T>): Promise<T> {
      const before = current(key)
      if (before && before.count >= ATTEMPTS.count) {
        const wait = Math.ceil((before.since + ATTEMPTS.pause - now()) / 1000)
        throw new Refusal('too-many', `Trop d'essais. Réessayez dans ${Math.ceil(wait / 60)} min, ou utilisez un autre moyen de vous connecter.`, { wait })
      }
      // Counted before the work, so that attempts sent together are all seen.
      if (wrong.size >= PLACES) wrong.clear()
      wrong.set(key, { since: before?.since ?? now(), count: (before?.count ?? 0) + 1 })
      const done = await work()
      wrong.delete(key)
      return done
    },
  }
}
