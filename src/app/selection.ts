import type { Id } from '../core/types'
import { find } from '../core/values'
import type { Desk } from './desk'
import { createStore, type Store } from './store'

/** What is chosen, on the plan and in the maquette alike: elements, or the line of a section. */
export interface Selection {
  state: Store<{ ids: readonly Id[] }>
  select(ids: readonly Id[]): void
}

export const sameIds = (a: readonly Id[], b: readonly Id[]) => a.length === b.length && a.every((id, i) => id === b[i])

export function createSelection(desk: Desk): Selection {
  const state = createStore<{ ids: readonly Id[] }>({ ids: [] })
  function select(ids: readonly Id[]) {
    const { elements, sections } = desk.state.get().project
    const there = ids.filter((id) => find(elements, id) ?? find(sections, id))
    if (!sameIds(there, state.get().ids)) state.set({ ids: there })
  }
  // What is gone is no longer chosen.
  desk.state.subscribe(() => select(state.get().ids))
  return { state, select }
}
