import { COLLECTIONS } from '../../core/links'
import type { Id, Project } from '../../core/types'

/**
 * A project loses its identity on its way to the worker. The entries that did not change are taken from the project
 * already here, so that what was worked out for them is used again.
 */
export function keepSame(before: Project | null, now: Project): Project {
  if (!before) return now
  const result: Record<string, unknown> = { ...now }
  for (const part of COLLECTIONS) {
    const [old, fresh] = [before[part], now[part]] as [Record<Id, unknown>, Record<Id, unknown>]
    let same = Object.keys(old).length === Object.keys(fresh).length
    const entries = Object.entries(fresh).map(([id, entry]): [Id, unknown] => {
      if (JSON.stringify(old[id]) === JSON.stringify(entry)) return [id, old[id]]
      same = false
      return [id, entry]
    })
    result[part] = same ? old : Object.fromEntries(entries)
  }
  return result as unknown as Project
}
