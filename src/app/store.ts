import { useSyncExternalStore } from 'react'

/** A state outside React, so that the 3D view and the calculations can follow it too. */
export interface Store<T> {
  get(): T
  set(change: Partial<T>): void
  subscribe(listener: () => void): () => void
}

export function createStore<T extends object>(start: T): Store<T> {
  let state = start
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    set(change) {
      state = { ...state, ...change }
      for (const listener of [...listeners]) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export function useStore<T, R>(store: Store<T>, pick: (state: T) => R): R {
  const now = () => pick(store.get())
  // The same without a browser, where a screen is only written out.
  return useSyncExternalStore(store.subscribe, now, now)
}
