import { choice, filled, flag, identifier, isObject, LIMITS, list, number, object, point, text } from './check'
import type { Check } from './check'

/** An object whose keys are identifiers chosen elsewhere. What they name may be gone: a note outlives its element. */
export const byName = (item: Check): Check => (data, at, found) => {
  if (!isObject(data)) return object({})(data, at, found)
  for (const key of Object.keys(data)) {
    const problem = identifier(key, [...at, key], found) ?? item(data[key], [...at, key], found)
    if (problem) return problem
  }
  return undefined
}

/** A place in space, or a place of the Pencil with its pressure. */
const three = list(number(), 3, 'il en manque', 3)
const share = number((v) => v >= 0 && v <= 1, 'il faut un nombre entre 0 et 1')

/** What the architect chose and wrote on the croquis. */
export const croquis: Check = object({}, {
  hand: object({}, { tool: choice('ink', 'pencil', 'felt'), looseness: share, seed: number() }),
  towards: number(),
  eye: choice('street', 'above'),
  section: identifier,
  hides: list(choice('facts'), 0, '', LIMITS.layers),
  people: flag,
  serving: byName(flag),
  notes: byName(object(
    { croquis: choice('angle', 'site', 'volume', 'section', 'plans', 'facades'), on: object({}, { element: identifier, at: three }) },
    { away: point, text: filled, strokes: list(list(three, 0, '', LIMITS.stroke), 0, '', LIMITS.count) },
  )),
  facts: byName(object({}, { away: point, isHidden: flag, text: object({ now: filled, was: text }) })),
})
