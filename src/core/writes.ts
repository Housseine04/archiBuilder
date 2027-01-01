import { isObject } from './check'
import { entryOf, fieldOf, withField } from './put'
import type { Collection, Element, Field, Id, Project } from './types'

/** A change that an answer makes, in an entry or in the settings. */
export type Write = { in: Collection; id: Id; field: Field; to: unknown } | { setting: true; field: Field; to: unknown }

export const withElements = (project: Project, elements: readonly Element[]): Project =>
  ({ ...project, elements: { ...project.elements, ...Object.fromEntries(elements.map((element) => [element.id, element])) } })

/** What a project would be with these changes to its entries. Nothing is checked. */
export function withWrites(project: Project, writes: readonly Write[]): Project {
  const next = { ...project }
  for (const write of writes) {
    if (!('in' in write)) continue
    const entry = withField(entryOf(next, write.in, write.id), write.field, write.to)
    Object.assign(next, { [write.in]: { ...next[write.in], [write.id]: entry } })
  }
  return next
}

/** What turns the levels and the elements of a project into those of another one. Nothing was added to them or removed. */
export function writesBetween(before: Project, after: Project): Write[] {
  return (['levels', 'elements'] as const).flatMap((collection) => {
    const [old, now]: Array<Record<Id, object>> = [before[collection], after[collection]]
    return Object.entries(now!).flatMap(([id, entry]) => {
      const was = old![id] as Record<string, unknown>
      return entry === was ? [] : Object.entries(entry).flatMap(([field, to]): Write[] =>
        (JSON.stringify(was[field]) === JSON.stringify(to) ? [] : [{ in: collection, id, field: [field], to }]))
    })
  })
}

/** The global values that something followed, and that it leaves for a value of its own. */
export function leftGlobals(project: Project, writes: readonly Write[]): Id[] {
  const left = writes.flatMap((write) => {
    const before = 'in' in write ? fieldOf(entryOf(project, write.in, write.id), write.field) : undefined
    return globalsIn(before).filter((id) => !globalsIn(write.to).includes(id))
  })
  return [...new Set(left)]
}

function globalsIn(data: unknown): Id[] {
  if (Array.isArray(data)) return data.flatMap(globalsIn)
  if (!isObject(data)) return []
  return typeof data.global === 'string' ? [data.global] : Object.values(data).flatMap(globalsIn)
}
