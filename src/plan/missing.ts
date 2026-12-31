import type { Collection, Field, Id, Param, Project } from '../core/types'
import { find } from '../core/values'

/** A value that is needed and not known. */
export interface Missing {
  in: Collection
  id: Id
  field?: Field
}

/** The entry to complete first when a parameter gives no number. `where` is the place of the parameter. */
export function causeOf(project: Project, param: Param, where: Missing): Missing {
  const isGlobalUnknown = 'global' in param && find(project.globals, param.global) !== undefined
  return isGlobalUnknown ? { in: 'globals', id: param.global, field: ['value'] } : where
}

export function withoutRepeats(missing: Missing[]): Missing[] {
  const seen = new Set<string>()
  return missing.filter((entry) => {
    const key = JSON.stringify([entry.in, entry.id, entry.field ?? null])
    return !seen.has(key) && seen.add(key)
  })
}
