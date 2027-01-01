import type { Point } from '../../core/types'
import type { Note } from '../../sheets/notes'
import type { Size, Spot } from '../../sheets/types'
import { REACH } from '../draft/constants'
import { toPlan, type View } from '../draft/view'
import { createStore, type Store } from '../store'
import { fromSheet, gap, inside, toSheet } from './flat'
import type { Guest } from './lightbox'

/** Places that the architect showed: a figure, or the two ends of what it measures. In pixels of the sheet. */
export type Places = readonly [Spot] | readonly [Spot, Spot]

export interface ReadingState {
  /** Waits for its figure. */
  pointed: Places | null
  /** The note that is looked at. */
  selected: string | null
  fingerDraws: boolean
}

/** A stroke shorter than this, in pixels of the screen, only points at a figure. */
const SHORTEST = 14

/** The hands on a sheet: a tap shows a figure, a stroke shows both ends of a dimension, and an end can be taken again. */
export function createReading(size: Size, notes: () => readonly Note[]): { state: Store<ReadingState>; hands: Omit<Guest, 'box' | 'paint'> } {
  const state = createStore<ReadingState>({ pointed: null, selected: null, fingerDraws: false })
  let stroke: { from: Spot; start: Spot; /** What was pointed at before. */ before: Places | null; isDrawn: boolean } | null = null
  let tip: Spot | null = null

  const near = (view: View, at: Spot, place: Point, reach: number) => gap(fromSheet(view, size, place), at) <= reach

  function tapped(at: Spot, view: View, reach: number) {
    const hit = notes().find((note) => note.at?.some((place) => near(view, at, place, reach)))
    state.set(hit ? { selected: hit.id, pointed: null } : { selected: null, pointed: [inside(size, toSheet(view, size, at))] })
  }

  return {
    state,
    hands: {
      fingerDraws: () => state.get().fingerDraws,
      down(at, hand, view) {
        const { pointed } = state.get()
        tip = at
        const taken = pointed?.length === 2 ? pointed.findIndex((place) => near(view, at, place, REACH[hand])) : -1
        // The other end stays where it is.
        stroke = taken < 0
          ? { from: inside(size, toSheet(view, size, at)), start: at, before: pointed, isDrawn: false }
          : { from: pointed![1 - taken]!, start: at, before: pointed, isDrawn: true }
      },
      move(at, view) {
        if (!stroke) return
        tip = at
        stroke.isDrawn ||= gap(at, stroke.start) >= SHORTEST
        if (stroke.isDrawn) state.set({ pointed: [stroke.from, inside(size, toSheet(view, size, at))], selected: null })
      },
      up(at, view) {
        if (!stroke) return
        const { isDrawn, from } = stroke
        stroke = tip = null
        const to = inside(size, toSheet(view, size, at))
        if (isDrawn && gap(from, to) > 0) state.set({ pointed: [from, to] })
        else tapped(at, view, REACH.pen)
      },
      abandon() {
        // A double tap shows the whole sheet, and its first tap meant nothing.
        state.set({ pointed: stroke?.before ?? null })
        stroke = tip = null
      },
      tap: (at, view) => tapped(at, view, REACH.finger),
      glass(view) {
        const { pointed } = state.get()
        // At the end that is pulled, which never leaves the sheet.
        return stroke?.isDrawn && pointed?.length === 2 ? fromSheet(view, size, pointed[1]) : tip
      },
    },
  }
}

/** The middle of some places, in the units of the view. */
export function middleOf(size: Size, at: readonly Point[]): Point {
  const sum = at.reduce<Point>(([x, y], place) => [x + place[0], y + place[1]], [0, 0])
  return toPlan({ x: 0, y: 0, scale: 1 }, fromSheet({ x: 0, y: 0, scale: 1 }, size, [sum[0] / at.length, sum[1] / at.length]))
}
