import type { Mine } from '../app/mine'
import { createStore, type Store } from '../app/store'
import type { Id } from '../core/types'
import { isAway, isRefused, reasonOf, type Client } from './api'
import type { Copies } from './copies'

/** What « Ma bibliothèque » needs of what this device keeps. */
export interface MineKept {
  state: { get(): { library: readonly Mine[] } }
  keepMine(mine: Mine): void
  forgetMine(id: Id): void
}

/** « Ma bibliothèque » of the account. This device keeps its copy of it, which is all that the screens read. */
export interface Library {
  /** Why the account does not take what this device keeps, in French. */
  state: Store<{ refusal: string | null }>
  /** Gives back the same thing, which also notes what the architect does for the account. From then on each follows the other. */
  follow<T extends MineKept>(kept: T): T
  /** Sends what was done here and takes what was done elsewhere. Nothing happens while nobody is signed in, and it never fails. */
  refresh(): Promise<void>
}

/** `alone` does one thing at a time over all the tabs of this device. */
export function createLibrary({ ask }: Client, copies: Pick<Copies, 'noteLibrary'>, isIn: () => boolean, alone: (work: () => Promise<void>) => Promise<void>): Library {
  const state = createStore<{ refusal: string | null }>({ refusal: null })
  let kept: MineKept | null = null
  /** What the architect did since the last exchange began, before anything says so on this device. */
  const touched = new Set<Id>()
  /** What this device could not write down as due. It stays here as it is, and is never taken for something that the account removed. */
  const unwritten = new Set<Id>()
  let running: Promise<void> | null = null
  let isAsked = false

  function note(id: Id, is: 'put' | 'removed') {
    touched.add(id)
    void copies.noteLibrary((now) => ({ ...now, due: { ...now.due, [id]: { is, mark: Math.random() } } })).then(() => {
      unwritten.delete(id)
      return refresh()
    }, () => void unwritten.add(id))
  }

  async function exchange({ state: { get }, keepMine, forgetMine }: MineKept) {
    touched.clear()
    const { isKnown, due } = await copies.noteLibrary((now) => now)
    const here = new Map(get().library.map((one) => [one.id, one]))
    // Kept in another tab a moment ago, it may not be here yet: it then stays due.
    const put = Object.keys(due).flatMap((id) => (due[id]!.is === 'put' ? here.get(id) ?? [] : []))
    const removed = Object.keys(due).filter((id) => due[id]!.is === 'removed')
    const told = new Set([...put.map(({ id }) => id), ...removed])
    const had = isKnown ? [] : [...here.values()].filter(({ id }) => !told.has(id))
    const { library } = await ask('POST /api/library', { body: { had, put, removed } })
    const left = await copies.noteLibrary((now) => ({ isKnown: true, due: Object.fromEntries(Object.entries(now.due).filter(([id, { mark }]) => !told.has(id) || mark !== due[id]!.mark)) }))
    const isDue = (id: Id) => touched.has(id) || unwritten.has(id) || Object.hasOwn(left.due, id)
    const [theirs, now] = [new Set(library.map(({ id }) => id)), new Map(get().library.map((one) => [one.id, one]))]
    for (const one of library) if (!isDue(one.id) && JSON.stringify(now.get(one.id)) !== JSON.stringify(one)) keepMine(one)
    // The account removed it, on another device or long ago.
    for (const id of now.keys()) if (!isDue(id) && !theirs.has(id)) forgetMine(id)
  }

  async function run(kept: MineKept) {
    try {
      while (isAsked) {
        isAsked = false
        const refusal = await alone(() => exchange(kept)).then(() => null, (error: unknown) => (isAway(error) || isRefused(error, 'signed-out') ? undefined : reasonOf(error)))
        if (refusal !== undefined) state.set({ refusal })
        // It is asked again when the connection is back, or at the next change.
        if (refusal !== null) isAsked = false
      }
    } finally {
      running = null
    }
  }

  function refresh(): Promise<void> {
    if (!kept || !isIn()) return Promise.resolve()
    isAsked = true
    return (running ??= run(kept))
  }

  return {
    state, refresh,
    follow(mine) {
      kept = mine
      void refresh()
      return {
        ...mine,
        keepMine(one: Mine) {
          note(one.id, 'put')
          mine.keepMine(one)
        },
        forgetMine(id: Id) {
          note(id, 'removed')
          mine.forgetMine(id)
        },
      }
    },
  }
}
