import type { Id } from '../core/types'
import { find } from '../core/values'
import type { Desk } from './desk'
import { createStore, type Store } from './store'

export interface SelectionState {
  /** Elements, or the line of a section. */
  ids: readonly Id[]
  /** The storey that is drawn. Null until the drawing screen chooses the first one. */
  storey: Id | null
  /** Counts the times that the architect asked to see what is chosen. */
  sought: number
}

/** What the architect is working on, on the plan and in the maquette alike. */
export interface Selection {
  state: Store<SelectionState>
  select(ids: readonly Id[]): void
  /** Chooses elements that may be out of sight, and brings them in front of the eyes. */
  seek(ids: readonly Id[]): void
  goTo(storey: Id | null): void
}

export const sameIds = (a: readonly Id[], b: readonly Id[]) => a.length === b.length && a.every((id, i) => id === b[i])

export function createSelection(desk: Pick<Desk, 'state'>): Selection {
  const state = createStore<SelectionState>({ ids: [], storey: null, sought: 0 })
  const there = (ids: readonly Id[]) => {
    const { elements, sections } = desk.state.get().project
    return ids.filter((id) => find(elements, id) ?? find(sections, id))
  }
  function select(ids: readonly Id[]) {
    const next = there(ids)
    if (!sameIds(next, state.get().ids)) state.set({ ids: next })
  }
  // What is gone is no longer chosen.
  desk.state.subscribe(() => select(state.get().ids))
  return {
    state, select,
    seek: (ids) => state.set({ ids: there(ids), sought: state.get().sought + 1 }),
    goTo(storey) {
      if (storey !== state.get().storey) state.set({ storey })
    },
  }
}
