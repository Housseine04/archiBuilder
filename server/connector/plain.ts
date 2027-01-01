import type { Collection, Command, Origin, Project } from '../../src/core/types'
import { invalid } from '../refusal'

/**
 * A project as Claude sees it and writes it: the value of a dimension is a number, or null when nobody knows it.
 * Where a value comes from is never for Claude to say: every number that it gives is a proposal made at the request of the architect.
 */

const VALUES = new Set(['position', 'width', 'sill', 'height', 'risers', 'thickness', 'depth', 'offset', 'elevation', 'value', 'slopes'])
/** Nothing else can be changed from a conversation: no sheet, no written figure, no setting, and no name of the project. */
const OPEN: readonly Collection[] = ['elements', 'levels', 'storeys', 'globals', 'assemblies', 'finishes', 'sections', 'elevations']
const REMOVABLE: readonly Collection[] = ['elements', 'sections', 'finishes']

type Data = Record<string, unknown>
const isData = (data: unknown): data is Data => typeof data === 'object' && data !== null && !Array.isArray(data)

/** An entry for Claude, without what only the app needs. */
export function plain(data: unknown): unknown {
  if (Array.isArray(data)) return data.map(plain)
  if (!isData(data)) return data
  if ('status' in data) return data.status === 'unknown' ? null : data.value
  return Object.fromEntries(Object.entries(data).filter(([key]) => key !== 'seen' && key !== 'printedArea').map(([key, one]) => [key, plain(one)]))
}

const proposed = (value: number, origin: Origin) => ({ status: 'proposed', value, origin, certainty: 1 })

/** The same thing with proposals in the place of numbers. A claim about where a value comes from is refused. */
function valued(data: unknown, key: string, origin: Origin): unknown {
  if (VALUES.has(key)) {
    if (data === null) return { status: 'unknown' }
    if (typeof data === 'number') return proposed(data, origin)
  }
  if (Array.isArray(data)) return data.map((one) => valued(one, '', origin))
  if (!isData(data)) return data
  if ('status' in data || 'seen' in data || 'origin' in data) throw invalid()
  return Object.fromEntries(Object.entries(data).map(([inside, one]) => [inside, valued(one, key === 'slopes' ? 'slopes' : inside, origin)]))
}

/** The commands of the core for what Claude asks. Anything that is not open to it is refused. */
export function commandsOf(project: Project, changes: unknown, request: string): Command[] {
  if (!Array.isArray(changes) || changes.length === 0) throw invalid()
  const origin: Origin = { kind: 'request', text: request }
  const seen = { status: 'proposed', origin, certainty: 1 }
  return changes.map((change): Command => {
    if (!isData(change)) throw invalid()
    const collection = (change.in ?? change.to ?? change.from) as Collection
    switch (change.do) {
      case 'add':
        if (!OPEN.includes(collection) || !isData(change.entry)) throw invalid()
        return { do: 'add', to: collection, entry: { ...(valued(change.entry, '', origin) as { id: string }), ...(collection === 'elements' && { seen }) } }
      case 'set': {
        if (!OPEN.includes(change.in as Collection) || !Array.isArray(change.field) || change.field.length === 0) throw invalid()
        const field = change.field as Array<string | number>
        if (field.some((part) => part === 'seen' || part === 'origin' || part === 'status' || part === 'printedArea')) throw invalid()
        const key = field.includes('slopes') ? 'slopes' : String(field.at(-1))
        return { do: 'set', in: change.in as Collection, id: String(change.id), field, to: valued(change.to, key, origin) }
      }
      case 'remove':
        if (!REMOVABLE.includes(change.from as Collection)) throw invalid()
        return { do: 'remove', from: change.from as Collection, id: String(change.id) }
      case 'move':
        return { do: 'move', ids: change.ids as string[], by: change.by as [number, number] }
      default:
        throw invalid()
    }
  })
}
