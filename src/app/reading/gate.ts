import type { Id } from '../../core/types'
import type { ClaudeAccount, ReadingApi } from '../../reading/exchange'
import { createStore, useStore, type Store } from '../store'

/** `client.ask` of src/online, for the addresses of Claude alone. */
export type Ask = <K extends keyof ReadingApi>(what: K, order: { at: Record<string, string>; body?: ReadingApi[K]['takes'] }) => Promise<ReadingApi[K]['gives']>

/** The Claude accounts that the architect let in. They are the same for every project. */
export interface Gate {
  /** Null until it is known. */
  state: Store<{ account: ClaudeAccount | null }>
  refresh(): Promise<void>
  /** Ends one at once. */
  disconnect(connection: Id): Promise<void>
}

export function createGate(ask: Ask): Gate {
  const state = createStore<{ account: ClaudeAccount | null }>({ account: null })
  const refresh = async () => state.set({ account: await ask('GET /api/claude', { at: {} }) })
  return {
    state, refresh,
    async disconnect(connection) {
      await ask('DELETE /api/claude/connections/:connection', { at: { connection } })
      await refresh()
    },
  }
}

const CLOSED: Gate['state'] = createStore({ account: null })

/** Null until it is known, and where Claude cannot reach the project. */
export const useAccount = (gate: Gate | null) => useStore(gate?.state ?? CLOSED, ({ account }) => account)
