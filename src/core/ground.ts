import { anything, choice, height, identifier, LIMITS, line, list, object, outline, param, point, text, value, variant } from './check'
import type { Check } from './check'
import { fieldName } from './french'
import type { Dig, Ground, Settings, Value } from './types'
import { known } from './values'

const landHeight = object({ above: choice('zero', 'sea'), value: value('altitude') })

const part = (required: Record<string, Check>, optional: Record<string, Check> = {}): Check =>
  object({ id: identifier, kind: anything, ...required }, { name: text, ...optional })

const mark = variant('kind', {
  point: part({ at: point, height: landHeight }),
  line: part({ path: line, height: landHeight }, { end: landHeight }),
  flat: part({ outline, height: landHeight }),
})

const side = variant('hold', {
  wall: object({ hold: anything, thickness: param('size') }),
  slope: object({ hold: anything, angle: param('slope') }),
  nothing: object({ hold: anything }),
})

const well: Check = (data, at, found) => {
  const problem = part({ outline, bottom: height, sides: list(side, 0, '', LIMITS.points) })(data, at, found)
  if (problem) return problem
  const { outline: { points }, sides } = data as Extract<Dig, { kind: 'well' }>
  return sides.length === points.length ? undefined : `${fieldName([...at, 'sides'])} : il en faut ${points.length}, un pour chaque côté du contour`
}

const dig = variant('kind', {
  well,
  ramp: part({ path: line, width: param('size'), from: height, to: height, left: side, right: side }),
})

/** The land around a building, and what is dug in it. Its questions are named after its parts, so no two have the same identifier. */
export const ground: Check = (data, at, found) => {
  const problem = object({ outline, marks: list(mark, 0, '', LIMITS.points), digs: list(dig, 0, '', LIMITS.holes) }, { zero: value('altitude') })(data, at, found)
  if (problem) return problem
  const { marks, digs } = data as Ground
  const ids = [...marks, ...digs].map(({ id }) => id)
  return new Set(ids).size === ids.length ? undefined : `${fieldName(at)} : deux de ses parties ont le même identifiant`
}

/** Height of level 0.00 above the sea: that of the surroundings, or that of the ground while they do not give it. */
export function zeroOf({ around, ground }: Settings): Value {
  const given = [around?.zero, ground?.zero].filter((zero) => zero !== undefined)
  return given.find(({ status }) => status !== 'unknown') ?? given[0] ?? { status: 'unknown' }
}

/** The relief of the maps only shapes a land that was drawn without any height, in a project that gives none to its ground either. */
export const isLeftToMaps = ({ ground, groundLevel }: Settings): boolean => ground?.marks.length === 0 && known(groundLevel) === undefined
