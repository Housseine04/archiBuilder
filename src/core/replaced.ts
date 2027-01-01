import { isObject } from './check'
import type { Draft } from './draft'
import { COLLECTIONS, keyOf } from './links'
import { inspectData } from './shape'
import type { Author, Collection, Element, Id, Project, Replaced } from './types'
import { find } from './values'

/**
 * Claude proposes: what it changes in something that was already there says so until the architect reviews it, and what was there before stays at hand.
 * A value that nobody knew needs no record, because its proposal speaks for itself.
 */

/** Entries without any value nor place on a sheet: nothing else in them can say that they are proposed. */
const SILENT: readonly Collection[] = ['storeys', 'finishes', 'sections', 'elevations']

type Entry = { id: Id }
type Fields = Record<string, unknown>

export const replacedAt = (project: Project, collection: Collection, id: Id): Replaced | undefined => find(project.replaced ?? {}, keyOf({ in: collection, id }))

/** The entry as it would be without what Claude did to it. Undefined when it would not be there. */
export function formerOf(project: Project, collection: Collection, id: Id): Entry | undefined {
  const [now, record] = [find<Entry>(project[collection], id), replacedAt(project, collection, id)]
  return record === undefined ? now : record === null ? undefined : formerly(now, record, id)
}

const formerly = (now: Entry | undefined, record: NonNullable<Replaced>, id: Id): Entry =>
  ({ id, ...Object.fromEntries(Object.entries({ ...now, ...record }).filter(([, data]) => data !== null)) })

/** What Claude removed and that the architect did not review yet. */
export const removedOf = (project: Project): Element[] =>
  Object.entries(project.replaced ?? {}).flatMap(([key, record]) => {
    const [collection, id] = key.split('/') as [Collection, Id]
    return collection === 'elements' && record && !find(project.elements, id) ? [formerly(undefined, record, id) as Element] : []
  })

/** Whether the records of data that comes from outside give back entries that can be read. */
export function areRecordsSound(project: Project): boolean {
  if (project.replaced === undefined) return true
  return isObject(project.replaced) && Object.entries(project.replaced).every(([key, record]) => {
    const [collection, id] = key.split('/') as [Collection, Id]
    if (!COLLECTIONS.includes(collection) || id === undefined) return false
    return record === null ? find<Entry>(project[collection], id) !== undefined : isObject(record) && inspectData(collection, formerOf(project, collection, id)).problem === undefined
  })
}

/** Keeps the record right after an entry was added, changed or removed. */
export function noteChange(draft: Draft, collection: Collection, before: Entry | undefined, after: Entry | undefined, author: Author): void {
  const id = (after ?? before)!.id
  const record = replacedAt(draft.project, collection, id)
  const keep = (next: Replaced | undefined) => { if (next !== record) draft.record(keyOf({ in: collection, id }), next) }
  if (author === 'architect') {
    // What the architect gives is no longer what Claude did.
    if (record) keep(before && after ? some(Object.keys(record).filter((field) => JSON.stringify(valueOf(before, field)) === JSON.stringify(valueOf(after, field))), record) : undefined)
    else if (!after) keep(undefined)
    return
  }
  if (record === undefined && (!before || isAskedFor(before))) return keep(!before && SILENT.includes(collection) ? null : undefined)
  const former = record === undefined ? before : record === null ? undefined : formerly(before, record, id)
  if (!former) return keep(after ? null : undefined)
  const fields = Object.keys({ ...former, ...after }).filter((field) => field !== 'id')
  keep(some(after ? fields.filter((field) => !isKept(valueOf(former, field), valueOf(after, field))) : fields, former as Fields))
}

const valueOf = (entry: Entry, field: string) => (entry as Fields)[field]

const some = (fields: string[], from: Fields): Replaced | undefined =>
  (fields.length === 0 ? undefined : Object.fromEntries(fields.map((field) => [field, from[field] ?? null])))

/** Claude itself added it for a request and it still waits: refusing it takes it away altogether. */
function isAskedFor(entry: Entry): boolean {
  const { seen } = entry as Partial<Element>
  return seen?.status === 'proposed' && seen.origin.kind === 'request'
}

/** What a reading writes beside a value or a line that stays as it was: other figures for it, and where its points were seen. */
const BESIDE = new Set(['candidates', 'sources'])

/** Whether nothing was lost: the same data, or a proposal where the value was unknown. */
function isKept(before: unknown, after: unknown): boolean {
  if (before === after) return true
  if (Array.isArray(before)) return Array.isArray(after) && before.length === after.length && before.every((item, i) => isKept(item, after[i]))
  if (!isObject(before) || !isObject(after)) return false
  if (before.status === 'unknown' && 'status' in after) return true
  const keys = Object.keys({ ...before, ...after })
  return keys.every((key) => BESIDE.has(key) || isKept(before[key], after[key]))
}
