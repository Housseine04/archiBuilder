import { RESTED } from './constants'
import type { Spot } from './view'

/** The last place where a hand stood still. On its way to a button it goes over the plan, and points at nothing. */
export function createRest() {
  let now: { at: Spot; last: Spot; since: number } | null = null
  let place: Spot | null = null
  const keep = (time: number) => {
    if (now && time - now.since >= RESTED.time) place = now.last
  }
  return {
    follow(at: Spot, time: number) {
      if (now && Math.hypot(at[0] - now.at[0], at[1] - now.at[1]) <= RESTED.within) {
        now.last = at
        return
      }
      keep(time)
      now = { at, last: at, since: time }
    },
    /** Where it stood before it went away, or null when it never stood still. */
    leave(time: number): Spot | null {
      keep(time)
      const last = place
      now = place = null
      return last
    },
  }
}
