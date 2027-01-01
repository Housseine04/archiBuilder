import { COLLECTIONS } from '../../src/core/links'
import type { Patch } from '../../src/core/session'
import type { Project } from '../../src/core/types'
import type { Placed } from '../../src/online/types'
import type { Store } from '../store'

/** The present state of a project, one row for each place, so that a change writes only what it touches. */

const PARTS = [...COLLECTIONS, 'settings', 'settled'] as const

const placeOf = (key: string): Pick<Placed, 'in' | 'id'> => {
  const cut = key.indexOf('/')
  return { in: key.slice(0, cut) as Placed['in'], id: key.slice(cut + 1) }
}

export function createPlaces(store: Store) {
  // With row numbers: the entries stay in the order in which they came.
  store.all('CREATE TABLE IF NOT EXISTS places (key TEXT UNIQUE, data TEXT)')
  const put = (key: string, data: unknown) => {
    store.all('INSERT INTO places VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET data = excluded.data', key, JSON.stringify(data))
  }
  return {
    fill(project: Project) {
      put('name/', project.name)
      for (const part of PARTS) for (const [id, entry] of Object.entries(project[part])) put(`${part}/${id}`, entry)
    },
    write(patch: Patch, side: 'before' | 'after') {
      for (const [key, change] of patch) {
        if (change[side] === undefined) store.all('DELETE FROM places WHERE key = ?', key)
        else put(key, change[side])
      }
    },
    read(id: string): Project {
      const project: Record<string, unknown> = { format: 1, id, name: '', settings: {}, ...Object.fromEntries(COLLECTIONS.map((part) => [part, {}])), settled: {} }
      for (const { key, data } of store.all<{ key: string; data: string }>('SELECT key, data FROM places ORDER BY rowid')) {
        const place = placeOf(key)
        if (place.in === 'name') project.name = JSON.parse(data)
        else (project[place.in] as Record<string, unknown>)[place.id] = JSON.parse(data)
      }
      return project as unknown as Project
    },
    /** What is now at these places. */
    at: (keys: Iterable<string>): Placed[] => [...keys].map((key) => {
      const [row] = store.all<{ data: string }>('SELECT data FROM places WHERE key = ?', key)
      return { ...placeOf(key), ...(row && { to: JSON.parse(row.data) as unknown }) }
    }),
  }
}
