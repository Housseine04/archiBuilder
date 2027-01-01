import { choice, filled, identifier, isObject, LIMITS, list, object, point, positive, value } from './check'
import type { Check } from './check'
import { byName } from './croquis'

const correction: Check = (data, at, found) =>
  object(isObject(data) && Object.hasOwn(data, 'hidden') ? { hidden: choice(true) } : { height: positive(LIMITS.distance) })(data, at, found)

/** The real neighbourhood: where the building lies in it, and what the architect decided about it. */
export const around: Check = object({
  extract: identifier,
  at: point,
  zero: value('altitude'),
  heights: object({ storey: value('size'), building: value('size'), tree: value('size') }),
  corrections: byName(correction),
  credits: list(object({ text: filled, link: filled }), 0, '', LIMITS.layers),
})
