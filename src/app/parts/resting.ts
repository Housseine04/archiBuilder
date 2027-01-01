/** Values that follow each other fast, of which only the one where the hand rests is told. */
export interface Resting<T> {
  /** A value on the way, and who wants it at this moment. */
  pass(value: T, give: (value: T) => void): void
  /** Tells at once the value that still waits. */
  settle(): void
  readonly isWaiting: boolean
}

/** `rest` in milliseconds. `onTold` is called after each value that was told. */
export function createResting<T>(rest: number, onTold: () => void = () => undefined): Resting<T> {
  let waiting: { value: T; give(value: T): void; timer: ReturnType<typeof setTimeout> } | undefined

  function settle() {
    if (!waiting) return
    const { value, give, timer } = waiting
    clearTimeout(timer)
    waiting = undefined
    give(value)
    onTold()
  }

  return {
    pass(value, give) {
      if (waiting) clearTimeout(waiting.timer)
      waiting = { value, give, timer: setTimeout(settle, rest) }
    },
    settle,
    get isWaiting() {
      return waiting !== undefined
    },
  }
}
