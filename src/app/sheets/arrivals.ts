import type { Command, Id, Sheet } from '../../core/types'
import type { Corners, Look, Size, Source } from '../../sheets/types'
import { createStore, type Store } from '../store'
import type { Drawer } from './drawer'

/** A photo, or a page of a PDF, that the architect is about to add. */
export interface Arrival {
  id: Id
  file: File
  /** Only the pages of a PDF have a number. */
  page: number | null
  name: string
  shows: Sheet['shows']
  isKept: boolean
  /** Null while it is being looked at. */
  look: Look | null
  source: Source | null
  /** As it will look, small. Null while it is being made. */
  picture: Blob | null
  /** Why it cannot be added, in French. */
  failure: string | null
}

export interface ArrivalsState {
  cards: readonly Arrival[]
  /** How many are added so far, while they are. */
  adding: { done: number; all: number } | null
}

export interface Arrivals {
  state: Store<ArrivalsState>
  take(files: readonly File[]): void
  change(id: Id, change: Partial<Pick<Arrival, 'name' | 'shows' | 'isKept'>>): void
  /** Other corners, another side up, another light. */
  recut(id: Id, source: Source): void
  /** Straightens what is kept, puts the files away, and gives the sheets for the project, as one step. */
  finish(): Promise<Command[]>
  dispose(): void
}

/** Pixels of a picture that only shows how a sheet will look. */
export const TRIAL = 1_200_000

export const wholeOf = ({ width, height }: Size): Corners => [[0, 0], [width, 0], [width, height], [0, height]]

/** A quarter turn to the right: the corner at the bottom left becomes the first one. */
export const turned = ({ corners: [a, b, c, d], ...rest }: Source): Source => ({ ...rest, corners: [d, a, b, c] })

/** A photo is evened, a scan and a PDF are kept as they are. */
export const firstSource = (look: Look, page: number | null): Source =>
  ({ ...(page !== null && { page }), corners: look.found ?? wholeOf(look.size), evened: look.found !== null })

/** Photos of a tablet all have the same name, which says nothing. */
const MUTE = /^(image|img|photo|dsc|scan)?[\s_-]*\d*$/i

export function nameFor(file: string, page: number | null, pages: number, number: number): string {
  const name = file.replace(/\.[^.]+$/, '').trim()
  const own = MUTE.test(name) ? `Feuille ${number}` : name
  return pages > 1 ? `${own}, page ${page}` : own
}

/** `known`: how many sheets the project already has. */
export function createArrivals(drawer: Drawer, known: number): Arrivals {
  const { darkroom } = drawer
  const state = createStore<ArrivalsState>({ cards: [], adding: null })
  let isOver = false
  let count = known
  /** One picture at a time: the memory of a tablet is small. */
  let last = Promise.resolve()
  const next = (work: () => Promise<void>) => { last = last.then(() => (isOver ? undefined : work())) }

  const card = (id: Id) => state.get().cards.find((one) => one.id === id)
  const change = (id: Id, by: Partial<Arrival>) =>
    state.set({ cards: state.get().cards.map((one) => (one.id === id ? { ...one, ...by } : one)) })
  const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

  const arrival = (file: File, page: number | null, name: string): Arrival =>
    ({ id: crypto.randomUUID(), file, page, name, shows: { kind: 'unknown' }, isKept: true, look: null, source: null, picture: null, failure: null })

  async function trial(id: Id, source: Source) {
    const { file } = card(id)!
    const { picture } = await darkroom.straighten(file, source, TRIAL)
    // Another turn may have been asked for meanwhile.
    if (card(id)?.source === source) change(id, { picture })
  }

  async function open(file: File, first: Arrival) {
    try {
      const pages = await darkroom.pages(file)
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
      const number = ++count
      const all = Array.from({ length: pages }, (_, i) => arrival(file, isPdf ? i + 1 : null, nameFor(file.name, i + 1, pages, number)))
      const { cards } = state.get()
      const at = cards.findIndex(({ id }) => id === first.id)
      state.set({ cards: [...cards.slice(0, at), ...all, ...cards.slice(at + 1)] })
      for (const { id, page } of all) {
        next(async () => {
          try {
            const look = await darkroom.look(file, page ?? 1)
            const source = firstSource(look, page)
            change(id, { look, source })
            await trial(id, source)
          } catch (error) {
            change(id, { failure: messageOf(error), isKept: false })
          }
        })
      }
    } catch (error) {
      change(first.id, { failure: messageOf(error), isKept: false })
    }
  }

  return {
    state,
    take(files) {
      for (const file of files) {
        const first = arrival(file, null, file.name)
        state.set({ cards: [...state.get().cards, first] })
        next(() => open(file, first))
      }
    },
    change,
    recut(id, source) {
      change(id, { source, picture: null })
      next(() => trial(id, source).catch((error: unknown) => change(id, { failure: messageOf(error), isKept: false })))
    },
    async finish() {
      const kept = state.get().cards.filter(({ isKept, source }) => isKept && source)
      state.set({ adding: { done: 0, all: kept.length } })
      try {
        await last
        const commands: Command[] = []
        for (const { id, file, name, shows, source } of kept) {
          const { size, picture, small } = await darkroom.straighten(file, source!, Infinity)
          await drawer.keep(id, { original: file, name: file.name, source: source!, straight: picture, small })
          commands.push({ do: 'add', to: 'sheets', entry: { id, name: name.trim() || 'Sans nom', shows, size: [size.width, size.height], source } })
          state.set({ adding: { done: commands.length, all: kept.length } })
        }
        return commands
      } finally {
        state.set({ adding: null })
      }
    },
    dispose() { isOver = true },
  }
}
