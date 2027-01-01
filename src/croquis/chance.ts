/** A number for a stroke, always the same for the same words: the hand trembles in the same way each time it draws the same thing. */
export function seedOf(...parts: readonly (string | number)[]): number {
  let state = 0x811c9dc5
  for (const part of parts) {
    const text = String(part)
    for (let i = 0; i < text.length; i++) state = Math.imul(state ^ text.charCodeAt(i), 0x01000193)
    state = Math.imul(state ^ 0x1f, 0x01000193)
  }
  state = Math.imul(state ^ (state >>> 16), 0x45d9f3b)
  return (state ^ (state >>> 15)) >>> 0
}

/** A value between -1 and 1 that changes slowly along a line. `wave` is the length over which it goes from one value to another. */
export function drift(next: () => number, length: number, wave: number): (at: number) => number {
  const values = Array.from({ length: Math.ceil(length / wave) + 3 }, () => next() * 2 - 1)
  const start = next()
  return (at) => {
    const place = Math.max(0, at / wave + start)
    const i = Math.min(values.length - 2, Math.floor(place))
    const t = place - i
    const eased = t * t * (3 - 2 * t)
    return values[i]! + (values[i + 1]! - values[i]!) * eased
  }
}
