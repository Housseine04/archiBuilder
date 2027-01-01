import type { Point } from '../../core/types'
import { held, lined, onScreen, toPicture, toProject, type Pair } from '../../sheets/place'
import type { Placed, Size, Spot } from '../../sheets/types'
import { REACH, STEADY } from '../draft/constants'
import { toPlan, toScreen, type View } from '../draft/view'
import { createStore, type Store } from '../store'
import { gap } from './flat'
import type { Guest } from './lightbox'

export interface LiningState {
  placed: Placed
  /** The places that were put on each other, at most two. */
  pairs: readonly Pair[]
  /** What the two places do not agree on, in metres. */
  gap: number
  fingerDraws: boolean
}

export interface Lining {
  state: Store<LiningState>
  hands: Omit<Guest, 'box' | 'paint'>
  /** Turned to an angle, around the first place that was put down, or around the middle of the sheet. */
  turn(rotation: number): string | null
  restart(): void
}

/** From how far a corner of the reference attracts, in pixels of the screen. */
const SNAP = 14

/**
 * Pulls a sheet onto what is already there. The first stroke takes a place of the sheet to where it belongs: the sheet moves.
 * The second one does the same elsewhere: the sheet turns around the first place, and takes its scale there when `isScaled` is false.
 */
export function createLining(size: Size, start: Placed, isScaled: boolean, corners: () => readonly Point[]): Lining {
  const first: LiningState = { placed: start, pairs: [], gap: 0, fingerDraws: false }
  const state = createStore(first)
  let pull: { spot: Spot; start: Spot; isMoved: boolean; before: LiningState; others: readonly Pair[] } | null = null
  let tip: Spot | null = null

  const snapped = (at: Spot, view: View): Point => {
    let [best, reach] = [toPlan(view, at), SNAP]
    for (const corner of corners()) {
      const away = gap(toScreen(view, corner), at)
      if (away < reach) [best, reach] = [corner, away]
    }
    return best
  }

  function to(at: Spot, view: View) {
    const { spot, before, others } = pull!
    const pair = { spot, point: snapped(at, view) }
    const [one] = others
    const { rotation, metresPerPixel } = before.placed
    const line = one ? lined(size, [one, pair], rotation, isScaled ? metresPerPixel : null) : lined(size, [pair], rotation, metresPerPixel)
    if (line) state.set({ ...line, pairs: [...others, pair] })
  }

  return {
    state,
    hands: {
      fingerDraws: () => state.get().fingerDraws,
      down(at, hand, view) {
        const before = state.get()
        const { pairs, placed } = before
        tip = at
        const taken = pairs.find(({ spot }) => gap(toScreen(view, toProject(placed, size, spot)), at) <= REACH[hand])
        // A place that is taken again goes elsewhere. Another stroke replaces the second place.
        pull = taken
          ? { spot: taken.spot, start: at, isMoved: false, before, others: pairs.filter((pair) => pair !== taken) }
          : { spot: toPicture(placed, size, toPlan(view, at)), start: at, isMoved: false, before, others: pairs.slice(0, 1) }
      },
      move(at, view) {
        tip = at
        if (!pull) return
        pull.isMoved ||= gap(at, pull.start) > STEADY
        if (pull.isMoved) to(at, view)
      },
      up(at, view) {
        if (pull?.isMoved) to(at, view)
        pull = tip = null
      },
      abandon() {
        if (pull) state.set(pull.before)
        pull = tip = null
      },
      tap: () => undefined,
      glass: (view) => (pull?.isMoved ? toScreen(view, toProject(state.get().placed, size, pull.spot)) : tip),
    },
    turn(rotation) {
      const { placed, pairs: [one] } = state.get()
      const spot: Spot = one?.spot ?? [size.width / 2, size.height / 2]
      state.set({ placed: held(size, spot, one?.point ?? toProject(placed, size, spot), rotation, placed.metresPerPixel), pairs: one ? [one] : [], gap: 0 })
      return null
    },
    restart: () => state.set({ ...first, fingerDraws: state.get().fingerDraws }),
  }
}

/** The four corners of a sheet on the screen. */
export function outlineOf(placed: Placed, { width, height }: Size, view: View): Spot[] {
  const [a, b, c, d, e, f] = onScreen(placed, { width, height }, view)
  return [[0, 0], [width, 0], [width, height], [0, height]].map(([x, y]) => [a * x! + c * y! + e, b * x! + d * y! + f] as const)
}
