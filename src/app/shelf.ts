import type { Id } from '../core/types'
import { VERSION, type Kept, type Mine, type Place } from './keep'
import { createStore, type Store } from './store'

export interface ShelfState {
  all: ReadonlyMap<Id, Kept>
  /** What the architect keeps for every project. */
  library: readonly Mine[]
  /** `refused` when this device keeps nothing, `overtaken` when another tab was faster and its version stays, `outdated` once a newer app took over. */
  keeping: 'kept' | 'refused' | 'overtaken' | 'outdated'
  /** The projects with a change that this device could not keep. */
  unkept: readonly Id[]
}

/** Everything that is kept. It is there at once, written as soon as possible, and follows the other tabs. */
export interface Shelf {
  state: Store<ShelfState>
  /** False when what is kept could not be read. It is then never written over. */
  isRead: boolean
  /** Keeps a change of the content, made here on what this tab knows of it. */
  put(kept: Kept): void
  /** Changes something beside the content, or its name. It is done to what is kept now, so that nothing made in another tab is lost. */
  amend(kept: Kept, change: (now: Kept) => Kept): void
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
/** After which time what could not be kept is tried again, in milliseconds. */
const AGAIN = 3000

/** What the place held when the app started, or null when it could not be read. */
export type Found = { all: Kept[]; library: Mine[] } | null

export const readAll = async (place: Place): Promise<Found> => ({ all: await place.list(), library: await place.library() })

type Change = (now: Kept) => Kept
const NONE: readonly Id[] = []

/** The other tabs take a project in again when its revision is another one: it goes up with what they show of it, and with nothing else. */
function changed(now: Kept, change: Change): Kept {
  const next = change(now)
  const isSame = next.project === now.project && next.views === now.views && next.removed === now.removed
  return { ...next, version: VERSION, revision: now.revision + (isSame ? 0 : 1) }
}

/** `before`: when the app was opened here the time before, or null. A clock that is wrong for one opening then erases nothing. */
export function createShelf(place: Place, found: Found, before: number | null): Shelf {
  const today = Math.min(Date.now(), before ?? 0)
  const isOver = ({ removed, version }: Kept) => version <= VERSION && removed !== null && today - removed > KEEPING_DAYS * DAY
  const all = found?.all ?? []
  const state = createStore<ShelfState>({ all: new Map(all.filter((one) => !isOver(one)).map((one) => [one.id, one])), library: found?.library ?? [], keeping: 'kept', unkept: NONE })
  const listeners = new Set<(kept: Kept) => void>()

  /** The revision of each project that was last read or written here. Any other one comes from another tab. */
  const seen = new Map(all.map(({ id, revision }) => [id, revision]))
  /** What still has to be written: whole projects, small changes, and entries of the library. */
  const due = new Set<Id>()
  const small = new Map<Id, Change[]>()
  const mineDue = new Map<Id, () => Promise<void>>()
  let isOutdated = false
  let again: ReturnType<typeof setTimeout> | null = null
  // One thing after the other. The last state is always written, even when changes come faster than they are kept.
  let storage = Promise.resolve()
  const next = (job: () => Promise<void>) => { storage = storage.then(job, job) }

  const remember = (kept: Kept) => state.set({ all: new Map(state.get().all).set(kept.id, kept) })
  // What a newer app keeps is not understood here.
  const isNewer = (id: Id) => (state.get().all.get(id)?.version ?? 0) > VERSION

  function put(kept: Kept) {
    if (isNewer(kept.id)) return
    remember({ ...kept, version: VERSION, revision: (state.get().all.get(kept.id)?.revision ?? 0) + 1 })
    due.add(kept.id)
    next(write)
  }

  function amend(kept: Kept, change: Change) {
    const { id } = kept
    if (isNewer(id)) return
    remember(changed(state.get().all.get(id) ?? kept, change))
    small.set(id, [...(small.get(id) ?? []), change])
    next(write)
  }

  function open(kept: Kept) {
    const { id } = kept
    if (isNewer(id)) return
    const opened = Date.now()
    const note = (now: Kept) => ({ ...now, opened })
    remember(changed(state.get().all.get(id) ?? kept, note))
    // Without it, only the project that opens first next time is another one.
    next(async () => { if (found && !isOutdated) await amendOne(id, [note]).catch(() => undefined) })
    next(write)
  }

  async function write() {
    const ids = new Set([...due, ...small.keys()])
    if (ids.size + mineDue.size + state.get().unkept.length === 0) return
    // What was changed in the meantime has its own turn, and is not refused yet.
    const unkept: Id[] = []
    let [isRefused, isOvertaken] = [false, false]
    for (const id of ids) {
      const way = await writeOne(id)
      if (way === 'refused') unkept.push(id)
      else if (way === 'overtaken') isOvertaken = true
    }
    for (const [id, job] of [...mineDue]) {
      if (!await isDone(job)) isRefused = true
      else if (mineDue.get(id) === job) mineDue.delete(id)
    }
    isRefused ||= unkept.length > 0
    state.set({ unkept: unkept.length > 0 ? unkept : NONE, keeping: isOutdated ? 'outdated' : isRefused ? 'refused' : isOvertaken ? 'overtaken' : 'kept' })
    if (isRefused && found && !isOutdated) again ??= setTimeout(tryAgain, AGAIN)
  }

  function tryAgain() {
    again = null
    next(write)
  }

  const isDone = async (job: () => Promise<void>) => found !== null && !isOutdated && job().then(() => true, () => false)

  /** What is refused stays to be done. */
  async function writeOne(id: Id): Promise<'kept' | 'refused' | 'overtaken'> {
    const changes = small.get(id) ?? []
    let isWhole = due.has(id)
    let isOvertaken = false
    const isKept = await isDone(async () => {
      small.delete(id)
      due.delete(id)
      if (isWhole) {
        isOvertaken = !await writeWhole(id)
        isWhole = false
        // They were a part of it.
        if (!isOvertaken) return
      }
      if (changes.length > 0) await amendOne(id, changes)
    })
    // Erased in the meantime, nothing of it is left to keep.
    if (isKept || !state.get().all.has(id)) return isOvertaken ? 'overtaken' : 'kept'
    if (isWhole) due.add(id)
    if (changes.length > 0) small.set(id, [...changes, ...(small.get(id) ?? []).filter((one) => !changes.includes(one))])
    return 'refused'
  }

  async function writeWhole(id: Id): Promise<boolean> {
    const mine = state.get().all.get(id)!
    const theirs = await place.write(mine, seen.get(id) ?? 0)
    seen.set(id, (theirs ?? mine).revision)
    if (!theirs) return true
    due.delete(id)
    takeIn(theirs)
    return false
  }

  async function amendOne(id: Id, changes: readonly Change[]) {
    let before: Kept | undefined
    const now = await place.amend(id, (kept) => {
      before = kept
      if (kept && kept.version > VERSION) return kept
      // Never kept until now, it is already changed here.
      return kept ? changes.reduce(changed, kept) : state.get().all.get(id)!
    })
    if (!before || before.revision === (seen.get(id) ?? 0)) seen.set(id, now.revision)
    // Something drawn here in the meantime is written next, and compared then.
    else if (!due.has(id)) takeIn(now)
  }

  async function readAgain(id: Id | null) {
    if (id === null && mineDue.size === 0) state.set({ library: await place.library() })
    const others = id === null ? await place.list() : [await place.read(id)]
    for (const other of others) {
      if (!other || due.has(other.id) || small.has(other.id)) continue
      const mine = state.get().all.get(other.id)
      if (other.revision !== (seen.get(other.id) ?? 0)) takeIn(other)
      // Opened, copied or sent elsewhere: the content is the same, and so is the history of whoever has it open.
      else if (mine && (mine.opened !== other.opened || mine.uncopied !== other.uncopied || mine.sent?.as !== other.sent?.as)) remember({ ...other, project: mine.project, views: mine.views })
    }
  }

  function takeIn(other: Kept) {
    seen.set(other.id, other.revision)
    remember(other)
    for (const listener of listeners) listener(other)
  }

  function keepLibrary(id: Id, library: readonly Mine[], job: () => Promise<void>) {
    state.set({ library })
    mineDue.set(id, job)
    next(write)
  }

  if (found) place.watch((id) => next(() => readAgain(id).catch(() => undefined)))
  for (const one of all) if (isOver(one)) next(() => place.remove(one.id).catch(() => undefined))
  place.onOutdated(() => {
    isOutdated = true
    state.set({ keeping: 'outdated' })
  })

  return {
    state,
    isRead: found !== null,
    put,
    amend,
    open,
    erase(id) {
      const { all } = state.get()
      state.set({ all: new Map([...all].filter(([other]) => other !== id)) })
      due.delete(id)
      small.delete(id)
      next(() => place.remove(id).catch(() => undefined))
      next(write)
    },
    keepMine: (mine) => keepLibrary(mine.id, [...state.get().library.filter(({ id }) => id !== mine.id), mine], () => place.keepMine(mine)),
    forgetMine: (id) => keepLibrary(id, state.get().library.filter((one) => one.id !== id), () => place.forgetMine(id)),
    onTheirs(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async settle() {
      // Nothing is ever written then, and the architect was told.
      if (!found) return
      next(write)
      for (let last; last !== storage;) await (last = storage)
      if (due.size + small.size + mineDue.size > 0) throw new Error('This device keeps no more')
    },
  }
}
