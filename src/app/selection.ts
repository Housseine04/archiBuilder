import type { Id } from '../core/types'
import { find } from '../core/values'
import type { Desk } from './desk'
import { createStore, type Store } from './store'

interface Chosen {
  /** Elements, or the line of a section. */
  ids: readonly Id[]
  /** The storey that is drawn. Null until the drawing screen chooses the first one. */
  storey: Id | null
}

/** What the architect is working on, on the plan and in the maquette alike. */
export interface Selection {
  state: Store<Chosen>
  select(ids: readonly Id[]): void
  goTo(storey: Id | null): void
}

export const sameIds = (a: readonly Id[], b: readonly Id[]) => a.length === b.length && a.every((id, i) => id === b[i])

export function createSelection(desk: Desk): Selection {
  const state = createStore<Chosen>({ ids: [], storey: null })
  function select(ids: readonly Id[]) {
    const { elements, sections } = desk.state.get().project
    const there = ids.filter((id) => find(elements, id) ?? find(sections, id))
    if (!sameIds(there, state.get().ids)) state.set({ ids: there })
  }
  // What is gone is no longer chosen.
  desk.state.subscribe(() => select(state.get().ids))
  return {
    state, select,
    goTo(storey) {
      if (storey !== state.get().storey) state.set({ storey })
    },
  }
}
