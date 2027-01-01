import type { CroquisAnchor, CroquisChoices, Id } from '../../core/types'
import type { CroquisSheet, Target } from '../../croquis'
import { hungOn, moved, noted } from '../../croquis/choices'
import type { Spot } from '../../draw/types'
import type { Tip } from '../draft/hands'
import { newId } from '../panels/value-commands'
import { createStore, type Store } from '../store'
import { noteAt, targetAt } from './found'
import { kept, longer, type Stroke } from './writing'

/** What the hands are doing on a croquis. */
export type Doing =
  | { step: 'look' }
  /** Waits for what a note is about: a new one, or the one named by `id`. */
  | { step: 'aim'; for: 'typed' | 'written' }
  | { step: 'aim'; for: 'hung'; id: Id }
  | { step: 'type'; on: CroquisAnchor }
  | { step: 'write'; on: CroquisAnchor; from: Spot | null }

export interface BenchState {
  doing: Doing
  chosen: Id | null
  /** A note that follows the hand, and how far it is from where the sheet shows it. */
  carried: { id: Id; by: Spot } | null
  /** What the note would hang on if the hand let go now. */
  aimed: Target | null
  /** What was written and is not on the sheet yet. */
  strokes: readonly Stroke[]
  refusal: string | null
}

/** Notes under the hand. Places are in millimetres of the croquis, y up, and `reach` is what the hand covers. */
export interface Bench {
  state: Store<BenchState>
  /** The croquis as it is now: what was waiting for it is on it. */
  show(sheet: CroquisSheet): void
  /** Whether a hand that goes down here takes something, instead of sliding the sheet. */
  takes(at: Spot, reach: number, tip: Tip): boolean
  hover(at: Spot | null): void
  down(at: Spot, reach: number, pressure: number): void
  /** Every place since the last time, with its pressure. */
  move(way: Stroke): void
  up(): void
  abandon(): void
  tap(at: Spot, reach: number): void
  choose(id: Id | null): void
  /** Starts a note, or gives one another thing to speak of. */
  aim(doing: Extract<Doing, { step: 'aim' }>): void
  /** What it is about: a place under the hand, or the whole sheet. */
  about(target: Target | null): void
  type(text: string): void
  takeBack(): void
  finish(): void
  cancel(): void
}

/** `change` writes new choices in the project, and gives the reason in French when they are refused, or null. */
export function createBench(change: (label: string, make: (choices: CroquisChoices) => CroquisChoices) => string | null): Bench {
  const state = createStore<BenchState>({ doing: { step: 'look' }, chosen: null, carried: null, aimed: null, strokes: [], refusal: null })
  const now = () => state.get()
  let sheet: CroquisSheet | null = null
  let held: { id: Id; from: Spot } | null = null
  let isWriting = false

  const look = (more: Partial<BenchState> = {}) => state.set({ doing: { step: 'look' }, aimed: null, ...more })

  function put(label: string, make: (choices: CroquisChoices) => CroquisChoices, more: Partial<BenchState>) {
    const refusal = change(label, make)
    look(refusal === null ? { refusal, ...more } : { refusal, carried: null, strokes: [] })
  }

  function add(note: Pick<Parameters<typeof noted>[2], 'text' | 'strokes' | 'away'>, on: CroquisAnchor) {
    const [id, croquis] = [newId(), sheet!.id]
    put('Ajouter une note', (choices) => noted(choices, id, { croquis, on, ...note }), { chosen: id })
  }

  const bench: Bench = {
    state,
    show(next) {
      sheet = next
      state.set({ ...(!held && { carried: null }), ...(now().doing.step !== 'write' && { strokes: [] }) })
    },
    takes(at, reach, tip) {
      const { doing, chosen } = now()
      if (doing.step !== 'look') return doing.step !== 'type' && tip !== 'finger'
      const note = noteAt(sheet?.notes ?? [], at, reach)
      // A finger slides the sheet, unless the note was chosen first.
      return note !== null && (tip !== 'finger' || note === chosen)
    },
    hover(at) {
      if (now().doing.step === 'aim') state.set({ aimed: at && targetAt(sheet?.targets ?? [], at) })
    },
    down(at, reach, pressure) {
      const { doing, strokes } = now()
      if (doing.step === 'aim') bench.hover(at)
      if (doing.step === 'write') {
        isWriting = true
        state.set({ strokes: [...strokes, [[...at, pressure]]] })
      }
      if (doing.step !== 'look') return
      const id = noteAt(sheet?.notes ?? [], at, reach)
      held = id === null ? null : { id, from: at }
      state.set({ chosen: id, refusal: null })
    },
    move(way) {
      const { doing, strokes } = now()
      const [x, y] = way.at(-1)!
      if (doing.step === 'aim') bench.hover([x, y])
      if (doing.step === 'write' && isWriting) state.set({ strokes: [...strokes.slice(0, -1), way.reduce(longer, strokes.at(-1)!)] })
      if (held) state.set({ carried: { id: held.id, by: [x - held.from[0], y - held.from[1]] } })
    },
    up() {
      const { doing, aimed, carried } = now()
      if (doing.step === 'aim' && aimed) bench.about(aimed)
      isWriting = false
      const note = held && sheet?.notes.find(({ id }) => id === held!.id)
      held = null
      if (!note || !carried) return
      const { box: { minX, maxX, minY, maxY }, from } = note
      put('Déplacer une note', (choices) => moved(choices, note, [(minX + maxX) / 2 + carried.by[0] - from[0], (minY + maxY) / 2 + carried.by[1] - from[1]]), {})
    },
    abandon() {
      held = null
      state.set({ carried: null, aimed: null, ...(isWriting && { strokes: now().strokes.slice(0, -1) }) })
      isWriting = false
    },
    tap(at, reach) {
      const { doing } = now()
      if (doing.step === 'look') state.set({ chosen: noteAt(sheet?.notes ?? [], at, reach), refusal: null })
      if (doing.step !== 'aim') return
      const target = targetAt(sheet?.targets ?? [], at)
      if (target) bench.about(target)
    },
    choose: (id) => look({ chosen: id, refusal: null, strokes: [] }),
    aim: (doing) => state.set({ doing, aimed: null, refusal: null, ...(doing.for !== 'hung' && { chosen: null }) }),
    about(target) {
      const { doing } = now()
      if (doing.step !== 'aim') return
      const [on, from] = [target?.on ?? {}, target?.spot ?? null]
      if (doing.for === 'hung') put('Raccrocher une note', (choices) => hungOn(choices, doing.id, sheet!.id, on), { chosen: doing.id })
      else state.set({ doing: doing.for === 'typed' ? { step: 'type', on } : { step: 'write', on, from }, aimed: target })
    },
    type(text) {
      const { doing } = now()
      if (doing.step === 'type' && text.trim()) add({ text: text.trim() }, doing.on)
    },
    takeBack: () => state.set({ strokes: now().strokes.slice(0, -1) }),
    finish() {
      const { doing, strokes } = now()
      if (doing.step !== 'write') return
      if (strokes.length === 0) look()
      else add(kept(strokes, doing.from ?? [0, 0]), doing.on)
    },
    cancel: () => look({ strokes: [] }),
  }
  return bench
}
