import type { Id } from '../core/types'
import { VERSION, type Kept, type Mine, type Place } from './keep'
import { createStore, type Store } from './store'

export interface ShelfState {
  all: ReadonlyMap<Id, Kept>
  /** What the architect keeps for every project. */
  library: readonly Mine[]
  /** `refused` when this device keeps nothing, `overtaken` when another tab was faster and its version stays. */
  keeping: 'kept' | 'refused' | 'overtaken'
}

/** Everything that is kept. It is there at once, written as soon as possible, and follows the other tabs. */
export interface Shelf {
  state: Store<ShelfState>
  /** False when what is kept could not be read. It is then never written over. */
  isRead: boolean
  /** Keeps a change. */
  put(kept: Kept): void
  /** Notes that it is opened now, which changes nothing of it. */
  open(kept: Kept): void
  /** For good, at once. */
  erase(id: Id): void
  keepMine(mine: Mine): void
  forgetMine(id: Id): void
  /** Told when another tab changed a project. */
  onTheirs(listener: (kept: Kept) => void): () => void
  /** Done once every change is written. Fails when this device does not keep one of them. */
  settle(): Promise<void>
}

const DAY = 24 * 60 * 60 * 1000
/** How long a deleted project can be taken back. */
export const KEEPING_DAYS = 30

/** What the place held when the app started, or null when it could not be read. */
export type Found = { all: Kept[]; library: Mine[] } | null

export const readAll = async (place: Place): Promise<Found> => ({ all: await place.list(), library: await place.library() })

/** `before`: when the app was opened here the time before, or null. A clock that is wrong for one opening then erases nothing. */
export function createShelf(place: Place, found: Found, before: number | null): Shelf {
  const today = Math.min(Date.now(), before ?? 0)
  const isOver = ({ removed, version }: Kept) => version <= VERSION && removed !== null && today - removed > KEEPING_DAYS * DAY
  const all = found?.all ?? []
  const state = createStore<ShelfState>({ all: new Map(all.filter((one) => !isOver(one)).map((one) => [one.id, one])), library: found?.library ?? [], keeping: 'kept' })
  const listeners = new Set<(kept: Kept) => void>()

  /** The revision of each project that was last read or written here. Any other one comes from another tab. */
  const seen = new Map(all.map(({ id, revision }) => [id, revision]))
  const due = new Set<Id>()
  // One thing after the other. The last state is always written, even when changes come faster than they are kept.
  let storage = Promise.resolve()
  const next = (job: () => Promise<void>) => { storage = storage.then(job, job) }

  const setKeeping = (keeping: ShelfState['keeping']) => { if (keeping !== state.get().keeping) state.set({ keeping }) }
  const remember = (kept: Kept) => state.set({ all: new Map(state.get().all).set(kept.id, kept) })
  const revisionOf = (id: Id) => state.get().all.get(id)?.revision ?? 0

  function keep(kept: Kept, revision: number) {
    // What a newer app keeps is not understood here.
    if ((state.get().all.get(kept.id)?.version ?? 0) > VERSION) return
    remember({ ...kept, version: VERSION, revision })
    due.add(kept.id)
    next(write)
  }

  async function write() {
    if (due.size === 0) return
    const ids = [...due]
    due.clear()
    const results: Array<ShelfState['keeping']> = []
    for (const id of ids) {
      const keeping = await writeOne(id).catch(() => 'refused' as const)
      results.push(keeping)
      // It is tried again with the next change.
      if (keeping === 'refused') due.add(id)
    }
    setKeeping((['refused', 'overtaken'] as const).find((one) => results.includes(one)) ?? 'kept')
  }

  async function writeOne(id: Id): Promise<ShelfState['keeping']> {
    if (!found) return 'refused'
    const mine = state.get().all.get(id)!
    const basedOn = seen.get(id) ?? 0
    const theirs = await place.write(mine, basedOn)
    seen.set(id, (theirs ?? mine).revision)
    if (!theirs) return 'kept'
    due.delete(id)
    takeIn(theirs)
    return mine.revision === basedOn ? 'kept' : 'overtaken'
  }

  async function readAgain(id: Id | null) {
    if (id === null) state.set({ library: await place.library() })
    const others = id === null ? await place.list() : [await place.read(id)]
    for (const other of others) if (other && !due.has(other.id) && other.revision !== (seen.get(other.id) ?? 0)) takeIn(other)
  }

  function takeIn(other: Kept) {
    seen.set(other.id, other.revision)
    remember(other)
    for (const listener of listeners) listener(other)
  }

  function keepLibrary(library: readonly Mine[], job: () => Promise<void>) {
    state.set({ library })
    next(async () => {
      if (!found) return setKeeping('refused')
      await job().catch(() => setKeeping('refused'))
    })
  }

  if (found) place.watch((id) => next(() => readAgain(id).catch(() => undefined)))
  for (const one of all) if (isOver(one)) next(() => place.remove(one.id).catch(() => undefined))

  return {
    state,
    isRead: found !== null,
    put: (kept) => keep(kept, revisionOf(kept.id) + 1),
    open: (kept) => keep({ ...kept, opened: Date.now() }, revisionOf(kept.id)),
    erase(id) {
      const { all } = state.get()
      state.set({ all: new Map([...all].filter(([other]) => other !== id)) })
      due.delete(id)
      next(() => place.remove(id).catch(() => undefined))
    },
    keepMine: (mine) => keepLibrary([...state.get().library.filter(({ id }) => id !== mine.id), mine], () => place.keepMine(mine)),
    forgetMine: (id) => keepLibrary(state.get().library.filter((one) => one.id !== id), () => place.forgetMine(id)),
    onTheirs(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async settle() {
      // Nothing is ever written then, and the architect was told.
      if (!found) return
      next(write)
      for (let last; last !== storage;) await (last = storage)
      if (due.size > 0) throw new Error('This device keeps no more')
    },
  }
}
