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
  /** How many are added so far, while they are. `sent` is the share of the present file that is online, from 0 to 1. */
  adding: { done: number; all: number; sent: number | null } | null
  /** Why they could not be added, in French. */
  refusal: string | null
}

export interface Arrivals {
  state: Store<ArrivalsState>
  take(files: readonly File[]): void
  change(id: Id, change: Partial<Pick<Arrival, 'name' | 'shows' | 'isKept'>>): void
  /** Other corners, another side up, another light. */
  recut(id: Id, source: Source): void
  /** Puts the files away, straightens what is kept, and gives the sheets to `add` as one step. True once they are in the project. */
  finish(add: (commands: Command[]) => string | null): Promise<boolean>
  /** Gives up what `finish` is doing. Everything is still there to begin again. */
  stop(): void
  dispose(): void
}

/** Pixels of a picture that only shows how a sheet will look. */
export const TRIAL = 1_200_000

export const wholeOf = ({ width, height }: Size): Corners => [[0, 0], [width, 0], [width, height], [0, height]]

/** A quarter turn to the right: the corner at the bottom left becomes the first one. */
export const turned = ({ corners: [a, b, c, d], ...rest }: Source): Source => ({ ...rest, corners: [d, a, b, c] })

/** A photo is evened, a scan and a PDF are kept as they are. */
const firstSource = (look: Look, page: number | null): Source =>
  ({ ...(page !== null && { page }), corners: look.found ?? wholeOf(look.size), evened: look.found !== null })

/** What every browser of the architect can show, and the server keep. A TIFF would open on the iPad alone. */
const isKnown = ({ type }: File) => !type.startsWith('image/') || /^image\/(jpeg|png|webp|hei[cf])/.test(type)

/** Photos of a tablet all have the same name, which says nothing. */
const MUTE = /^(image|img|photo|dsc|scan)?[\s_-]*\d*$/i

function nameFor(file: string, page: number | null, pages: number, number: number): string {
  const name = file.replace(/\.[^.]+$/, '').trim()
  const own = MUTE.test(name) ? `Feuille ${number}` : name
  return pages > 1 ? `${own}, page ${page}` : own
}

/** `known`: how many sheets the project already has. */
export function createArrivals(drawer: Drawer, known: number): Arrivals {
  const { darkroom } = drawer
  const state = createStore<ArrivalsState>({ cards: [], adding: null, refusal: null })
  let isOver = false
  let giveUp = new AbortController()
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
      if (!isKnown(file)) throw new Error('Cette image ne peut pas être ajoutée. Il faut un PDF, ou une image JPEG, PNG, WebP ou HEIC.')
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
    async finish(add) {
      const kept = state.get().cards.filter(({ isKept, source }) => isKept && source)
      const all = kept.length
      const { signal } = giveUp = new AbortController()
      const show = (done: number, sent: number | null) => state.set({ adding: { done, all, sent } })
      state.set({ refusal: null })
      show(0, null)
      try {
        await last
        const commands: Command[] = []
        /** The pages of a PDF share their file. */
        const taken = new Map<File, NonNullable<Sheet['file']>>()
        for (const { id, file, name, shows, source } of kept) {
          const at = commands.length
          show(at, null)
          const original = taken.get(file) ?? await drawer.take(file, { signal, progress: (share) => show(at, share) }).catch((error: unknown) => {
            throw new Error(`« ${file.name} » : ${messageOf(error)}`, { cause: error })
          })
          signal.throwIfAborted()
          taken.set(file, original)
          show(at, null)
          const { size } = await drawer.straighten(original.id, file, source!)
          signal.throwIfAborted()
          commands.push({ do: 'add', to: 'sheets', entry: { id, name: name.trim() || 'Sans nom', shows, size: [size.width, size.height], file: original, source } })
        }
        const refusal = add(commands)
        state.set({ refusal })
        return refusal === null
      } catch (error) {
        if (!signal.aborted) state.set({ refusal: messageOf(error) })
        return false
      } finally {
        state.set({ adding: null })
      }
    },
    stop: () => giveUp.abort(),
    dispose() {
      isOver = true
      giveUp.abort()
    },
  }
}
