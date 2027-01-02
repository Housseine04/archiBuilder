import { ATTEMPTS } from '../limits'
import { Refusal } from '../refusal'

/** More places than an architect ever signs in from. Beyond that, the count starts again rather than filling the memory. */
const PLACES = 5000

/**
 * Wrong attempts, by place and by way of signing in. The pause is short and holds for that place only, so nobody can lock the architect out.
 * Kept in memory: an address is never written down, and a stranger cannot use up what may be written in a day.
 * The object forgets it whenever it sleeps, so this only slows guessing down: what it guards has to be too long to be guessed,
 * as a code of 100 random bits is. A short secret needs a count that is written, as the codes of the connector have.
 * `words` is what is said during the pause.
 */
export function createAttempts(now: () => number, words: (minutes: number) => string) {
  const wrong = new Map<string, { count: number; since: number }>()
  const current = (key: string) => {
    const found = wrong.get(key)
    return found && now() - found.since < ATTEMPTS.pause ? found : undefined
  }
  /**
   * Counts one attempt before it is made, so that those sent together are all seen. What it gives is called when it succeeds, and takes this one back:
   * the wrong ones before it still count, or whoever has one right code could try others without end.
   */
  function begin(key: string): () => void {
    const place = current(key) ?? { count: 0, since: now() }
    if (place.count >= ATTEMPTS.count) {
      const wait = Math.ceil((place.since + ATTEMPTS.pause - now()) / 1000)
      throw new Refusal('too-many', words(Math.ceil(wait / 60)), { wait })
    }
    if (wrong.size >= PLACES) wrong.clear()
    place.count++
    wrong.set(key, place)
    return () => { place.count-- }
  }

  return {
    begin,
    /** Does the work unless there were too many wrong attempts. */
    async count<T>(key: string, work: () => Promise<T>): Promise<T> {
      const succeeded = begin(key)
      const done = await work()
      succeeded()
      return done
    },
  }
}
