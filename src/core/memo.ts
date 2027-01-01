/** Works out an answer the first time that it is asked for. */
export function lazy<T>(answer: () => T): () => T {
  let known: { value: T } | undefined
  return () => (known ??= { value: answer() }).value
}

/** Works out each answer the first time that it is asked for. */
export function once<K, T>(answer: (key: K) => T): (key: K) => T {
  const known = new Map<K, T>()
  return (key) => {
    if (!known.has(key)) known.set(key, answer(key))
    return known.get(key)!
  }
}

/**
 * Remembers one result for each entry, for as long as everything it was made from is the same.
 * Entries are never modified in place, so the same entry means the same content.
 */
export function memo<K extends object, T>(): (entry: K, inputs: readonly unknown[], make: () => T) => T {
  const kept = new WeakMap<K, { inputs: readonly unknown[]; result: T }>()
  return (entry, inputs, make) => {
    const before = kept.get(entry)
    if (before && before.inputs.length === inputs.length && before.inputs.every((input, i) => input === inputs[i])) return before.result
    const result = make()
    kept.set(entry, { inputs, result })
    return result
  }
}
