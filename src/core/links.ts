import { contentsOf } from './shape'
import type { Collection, Id, Project } from './types'

export const COLLECTIONS = [
  'globals', 'levels', 'storeys', 'assemblies', 'finishes', 'elements', 'sheets', 'dimensions', 'sections', 'elevations',
] as const satisfies readonly Collection[]

/** Everything that a project holds besides its name, by place. */
export const PARTS = [...COLLECTIONS, 'settings', 'settled', 'replaced'] as const

export interface Place {
  in: Collection
  id: Id
}

export const keyOf = (place: Place) => `${place.in}/${place.id}`

/** The entries that refer to this one. */
export function usersOf(project: Project, collection: Collection, id: Id): Place[] {
  const users: Place[] = []
  for (const name of COLLECTIONS) {
    for (const entry of Object.values(project[name])) {
      if (contentsOf(name, entry).refs.some((ref) => ref.id === id && ref.in === collection)) {
        users.push({ in: name, id: entry.id })
      }
    }
  }
  return users
}
