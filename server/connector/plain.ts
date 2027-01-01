import type { Collection, Command, Origin } from '../../src/core/types'
import { Refusal } from '../refusal'

/**
 * A project as Claude sees it and writes it: the value of a dimension is a number, or null when nobody knows it.
 * Where a value comes from is never for Claude to say: every number that it gives is a proposal made at the request of the architect.
 */

const VALUES = new Set([
  'position', 'width', 'sill', 'height', 'risers', 'thickness', 'depth', 'offset', 'elevation', 'value',
  // Caps, ledges and jambs, landings, then roofs and what is in them.
  'left', 'right', 'out', 'beside', 'start', 'end', 'at', 'length', 'overhang', 'gable', 'slope', 'flatAbove', 'up', 'walls', 'front', 'sides',
  'slopes', 'mullions', 'transoms',
])
/** Several values under one name, each with a number in the place of its own. */
const SEVERAL = new Set(['slopes', 'mullions', 'transoms'])
/** Nothing else can be changed from a conversation: no sheet, no written figure, no setting, and no name of the project. */
const OPEN: readonly Collection[] = ['elements', 'levels', 'storeys', 'globals', 'assemblies', 'finishes', 'sections', 'elevations']
/** Kept by the app: who gave a value, from where, and whether the architect accepted it. */
const OURS = ['status', 'seen', 'sources', 'origin', 'printedArea']
const REMOVABLE: readonly Collection[] = ['elements', 'sections', 'finishes']

type Data = Record<string, unknown>
const isData = (data: unknown): data is Data => typeof data === 'object' && data !== null && !Array.isArray(data)

/** An entry for Claude, without what only the app needs. */
export function plain(data: unknown): unknown {
  if (Array.isArray(data)) return data.map(plain)
  if (!isData(data)) return data
  if ('status' in data) return data.status === 'unknown' ? null : data.value
  return Object.fromEntries(Object.entries(data).filter(([key]) => !OURS.includes(key)).map(([key, one]) => [key, plain(one)]))
}

const no = (text: string) => new Refusal('refused', text)
const notOpen = () => no("Ceci ne peut pas être changé depuis une conversation. L'architecte le fait dans l'application.")
const notYours = () => no("N'indique ni état ni origine : donne un nombre, ou null quand la valeur est inconnue.")

const proposed = (value: number, origin: Origin) => ({ status: 'proposed', value, origin, certainty: 1 })

/** The same thing with proposals in the place of numbers. A claim about where a value comes from is refused. */
function valued(data: unknown, key: string, origin: Origin): unknown {
  if (VALUES.has(key)) {
    if (data === null) return { status: 'unknown' }
    if (typeof data === 'number') return proposed(data, origin)
  }
  if (Array.isArray(data)) return data.map((one) => valued(one, SEVERAL.has(key) ? key : '', origin))
  if (!isData(data)) return data
  if (OURS.some((name) => name in data)) throw notYours()
  return Object.fromEntries(Object.entries(data).map(([inside, one]) => [inside, valued(one, SEVERAL.has(key) ? key : inside, origin)]))
}

/** The commands of the core for what Claude asks. Anything that is not open to it is refused. */
export function commandsOf(changes: unknown, request: string): Command[] {
  if (!Array.isArray(changes) || changes.length === 0) throw no('changes : il faut une liste de commandes.')
  const origin: Origin = { kind: 'request', text: request }
  return changes.map((change) => commandOf(change, origin))
}

function commandOf(change: unknown, origin: Origin): Command {
  if (!isData(change)) throw no('changes : il faut une liste de commandes.')
  // The core checks each part of a command again: here only what is open to Claude is decided.
  const { do: what, ...given } = change
  const check = (collections: readonly Collection[], collection: unknown) => { if (!collections.includes(collection as Collection)) throw notOpen() }
  switch (what) {
    case 'add': {
      check(OPEN, given.to)
      const entry = { ...(valued(given.entry, '', origin) as Data), ...(given.to === 'elements' && { seen: { status: 'proposed', origin, certainty: 1 } }) }
      return { do: 'add', to: given.to, entry } as unknown as Command
    }
    case 'set': {
      check(OPEN, given.in)
      const field: unknown[] = Array.isArray(given.field) ? given.field : [given.field]
      if (field.some((part) => OURS.includes(String(part)))) throw notYours()
      const [holder, last] = [String(field.at(-2)), String(field.at(-1))]
      return { do: 'set', in: given.in, id: given.id, field, to: valued(given.to, SEVERAL.has(holder) ? holder : last, origin) } as Command
    }
    case 'remove':
      check(REMOVABLE, given.from)
      return { do: 'remove', from: given.from, id: given.id } as Command
    case 'move':
      return { do: 'move', ids: given.ids, by: given.by } as Command
    default:
      throw notOpen()
  }
}
