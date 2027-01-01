import { COLLECTIONS, PARTS } from '../../src/core/links'
import type { Patch } from '../../src/core/session'
import type { Project } from '../../src/core/types'
import type { Placed } from '../../src/online/types'
import { createTexts, PART, type Store } from '../store'

/** The present state of a project, one row for each place, so that a change writes only what it touches. */

const placeOf = (key: string): Pick<Placed, 'in' | 'id'> => {
  const cut = key.indexOf('/')
  return { in: key.slice(0, cut) as Placed['in'], id: key.slice(cut + 1) }
}

export function createPlaces(store: Store) {
  // With row numbers: the entries stay in the order in which they came.
  store.all('CREATE TABLE IF NOT EXISTS places (key TEXT UNIQUE, data TEXT)')
  // What is too long for a row, such as everything that the Pencil wrote on the croquis, is cut, and its place holds null.
  const texts = createTexts(store)
  const longOf = (key: string) => `place ${key}`
  const put = (key: string, data: unknown) => {
    const text = JSON.stringify(data)
    const isLong = text.length > PART
    texts.remove(longOf(key))
    if (isLong) texts.write(longOf(key), text)
    store.all('INSERT INTO places VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET data = excluded.data', key, isLong ? null : text)
  }
  const dataOf = (key: string, text: string | null): unknown => JSON.parse(text ?? texts.read(longOf(key))!)
  return {
    fill(project: Project) {
      put('name/', project.name)
      for (const part of PARTS) for (const [id, entry] of Object.entries(project[part] ?? {})) put(`${part}/${id}`, entry)
    },
    write(patch: Patch, side: 'before' | 'after') {
      for (const [key, change] of patch) {
        if (change[side] !== undefined) put(key, change[side])
        else {
          store.all('DELETE FROM places WHERE key = ?', key)
          texts.remove(longOf(key))
        }
      }
    },
    read(id: string): Project {
      const project: Record<string, unknown> = { format: 1, id, name: '', settings: {}, ...Object.fromEntries(COLLECTIONS.map((part) => [part, {}])), settled: {} }
      for (const { key, data } of store.all<{ key: string; data: string | null }>('SELECT key, data FROM places ORDER BY rowid')) {
        const place = placeOf(key)
        if (place.in === 'name') project.name = dataOf(key, data)
        else ((project[place.in] ??= {}) as Record<string, unknown>)[place.id] = dataOf(key, data)
      }
      return project as unknown as Project
    },
    /** What is now at these places. */
    at: (keys: Iterable<string>): Placed[] => [...keys].map((key) => {
      const [row] = store.all<{ data: string | null }>('SELECT data FROM places WHERE key = ?', key)
      return { ...placeOf(key), ...(row && { to: dataOf(key, row.data) }) }
    }),
  }
}
