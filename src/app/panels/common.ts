import type { Command, Field } from '../../core/types'
import { fieldOf } from '../../core/put'

/** A list that is never empty. */
export type Some<T> = readonly [T, ...T[]]

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** What several entries have in common, or null when they differ. */
export function common<E, T>(entries: Some<E>, pick: (entry: E) => T): { value: T } | null {
  const [first, ...others] = entries
  const value = pick(first)
  return others.every((one) => same(pick(one), value)) ? { value } : null
}

/** Gives the same value to the same field of several entries, where it is not there yet. Null takes the field away. */
export function setAll(collection: 'elements' | 'assemblies', entries: ReadonlyArray<{ id: string }>, field: Field, to: unknown): Command[] {
  return entries.flatMap((entry): Command[] => (same(fieldOf(entry, field) ?? null, to) ? [] : [{ do: 'set', in: collection, id: entry.id, field, to }]))
}
