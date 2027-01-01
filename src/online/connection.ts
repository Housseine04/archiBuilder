import { createStore, type Store } from '../app/store'

/** Whether the server can be reached. Nothing else decides it, so that every screen says the same. */
export interface Connection {
  state: Store<{ isLost: boolean }>
  /** A request had no answer: it is tried again from time to time until one has. */
  failed(): void
  /** Something looks wrong: asks the server at once. Done when `state` says what came of it. */
  check(): Promise<void>
  /** Told each time the server answers again. */
  onBack(listener: () => void): () => void
  dispose(): void
}

/** What the browser says of the network and of the page. */
export interface Signals {
  isOnline(): boolean
  isHidden(): boolean
  /** The network came or went, or the page came back in front. */
  onChange(listener: () => void): () => void
}

/** Time before the next attempt, in milliseconds: it doubles each time. */
const [FIRST, LONGEST] = [1000, 30_000]
/** Failing again this soon after it came back, it was not really back, and the attempts go on getting rarer. */
const SOON = 2000

/** `probe` asks the server anything, and fails when there is no answer. */
export function createConnection(probe: () => Promise<unknown>, signals: Signals): Connection {
  const state = createStore({ isLost: !signals.isOnline() })
  const listeners = new Set<() => void>()
  let pause = FIRST
  let timer: ReturnType<typeof setTimeout> | null = null
  let asking: Promise<void> | null = null
  let backAt = -Infinity

  function stopWaiting() {
    if (timer) clearTimeout(timer)
    timer = null
  }

  const ask = () => (asking ??= (async () => {
    stopWaiting()
    const isAnswered = await probe().then(() => true, () => false)
    asking = null
    if (isAnswered) back()
    else failed()
  })())

  function back() {
    stopWaiting()
    if (!state.get().isLost) return
    backAt = Date.now()
    state.set({ isLost: false })
    for (const listener of [...listeners]) listener()
  }

  function failed() {
    if (!state.get().isLost) {
      if (Date.now() - backAt > SOON) pause = FIRST
      state.set({ isLost: true })
    }
    // In the background, the system stops the page anyway. It asks again when it comes back.
    if (timer || asking || signals.isHidden()) return
    timer = setTimeout(() => void ask(), pause)
    pause = Math.min(pause * 2, LONGEST)
  }

  const unlisten = signals.onChange(() => {
    if (!signals.isOnline()) return failed()
    if (signals.isHidden()) return
    pause = FIRST
    if (state.get().isLost) void ask()
  })
  if (state.get().isLost) failed()

  return {
    state, failed,
    check: ask,
    onBack(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispose() {
      stopWaiting()
      unlisten()
    },
  }
}
