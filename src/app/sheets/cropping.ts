import type { Corners, Size, Spot } from '../../sheets/types'
import { createStore, type Store } from '../store'
import { fromSheet, gap, inside } from './flat'
import type { Guest } from './lightbox'

export interface CroppingState {
  /** In pixels of the preview. */
  corners: Corners
  /** The corner that is being pulled. */
  held: number | null
}

/**
 * The hands on the four corners of a sheet. The nearest corner goes as the hand goes, from wherever the hand was put down:
 * neither the finger nor the Pencil has to cover it. A corner that would cross the others stays where it can.
 */
export function createCropping(size: Size, start: Corners, onDone: (corners: Corners) => void): { state: Store<CroppingState>; hands: Omit<Guest, 'box' | 'paint'> } {
  const state = createStore<CroppingState>({ corners: start, held: null })
  let pull: { corner: number; start: Spot; before: Corners } | null = null

  function to(at: Spot, scale: number) {
    const { corner, start: from, before } = pull!
    const [x, y] = before[corner]!
    const next = before.with(corner, inside(size, [x + ((at[0] - from[0]) * 1000) / scale, y + ((at[1] - from[1]) * 1000) / scale])) as unknown as Corners
    if (goesAround(next)) state.set({ corners: next })
  }

  return {
    state,
    hands: {
      fingerDraws: () => true,
      down(at, _tip, view) {
        const { corners } = state.get()
        const away = corners.map((corner) => gap(fromSheet(view, size, corner), at))
        const corner = away.indexOf(Math.min(...away))
        pull = { corner, start: at, before: corners }
        state.set({ held: corner })
      },
      move(at, view) { if (pull) to(at, view.scale) },
      up(at, view) {
        if (!pull) return
        to(at, view.scale)
        pull = null
        state.set({ held: null })
        onDone(state.get().corners)
      },
      abandon() {
        if (pull) state.set({ corners: pull.before, held: null })
        pull = null
      },
      tap: () => undefined,
      glass(view) {
        const { corners, held } = state.get()
        return held === null ? null : fromSheet(view, size, corners[held]!)
      },
    },
  }
}

/** Clockwise and without crossing, as the core asks, and never thinner than some pixels. */
export function goesAround(corners: Corners): boolean {
  return corners.every((b, i) => {
    const [a, c] = [corners.at(i - 1)!, corners[(i + 1) % 4]!]
    return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 400
  })
}
