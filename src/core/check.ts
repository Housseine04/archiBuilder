import { fieldName } from './french'
import { areaOf, crossesItself } from './geometry'
import type { Candidate, Collection, ElementType, Field, GlobalValue, Id, Origin, Param, Path } from './types'

/**
 * Small checkers for data that comes from outside. Each one returns a French problem, or undefined.
 * On the way they collect what the data refers to, so the shape of the project is described only once.
 */
export type Check = (data: unknown, at: Field, found: Found) => string | undefined

export interface Found {
  refs: Array<{ in: Collection; id: Id; type?: ElementType }>
  values: Array<{ at: Field; param: Param; rule: Rule }>
  /** Figures that say where they come from. */
  claims: Array<{ at: Field; data: { status?: string; origin?: Origin } }>
}

export type Rule = 'size' | 'distance' | 'slope' | 'angle' | 'direction' | 'count'

export const RULES: Record<Rule, { unit: GlobalValue['unit']; accepts(value: number): boolean; needs: string }> = {
  size: { unit: 'm', accepts: (v) => v > 0, needs: 'il faut une valeur supérieure à zéro' },
  distance: { unit: 'm', accepts: () => true, needs: 'il faut un nombre' },
  slope: { unit: 'deg', accepts: (v) => v > 0 && v < 90, needs: 'il faut un angle entre 0 et 90 degrés' },
  angle: { unit: 'deg', accepts: (v) => v > 0 && v < 180, needs: 'il faut un angle entre 0 et 180 degrés' },
  direction: { unit: 'deg', accepts: () => true, needs: 'il faut un nombre' },
  count: { unit: 'count', accepts: (v) => Number.isInteger(v) && v > 0, needs: 'il faut un nombre entier supérieur à zéro' },
}

export const FORBIDDEN_NAMES = new Set<unknown>(['__proto__', 'constructor', 'prototype'])

const fail = (at: Field, problem: string) => `${fieldName(at)} : ${problem}`

export function isObject(data: unknown): data is Record<string, unknown> {
  return typeof data === 'object' && data !== null && !Array.isArray(data)
}

const isNumber = (data: unknown): data is number => typeof data === 'number' && Number.isFinite(data)

export const anything: Check = () => undefined

export const text: Check = (data, at) =>
  typeof data === 'string' ? undefined : fail(at, 'il faut un texte')

export const filled: Check = (data, at) =>
  typeof data === 'string' && data.trim() !== '' ? undefined : fail(at, 'il faut un texte non vide')

/** Ids are joined with ':', '/' and '#' to name questions, warnings and outputs, so they contain none of these. */
export const identifier: Check = (data, at) =>
  typeof data === 'string' && /^[\w.-]+$/.test(data) && !FORBIDDEN_NAMES.has(data) ? undefined : fail(at, 'identifiant non valable')

export const flag: Check = (data, at) =>
  typeof data === 'boolean' ? undefined : fail(at, 'il faut répondre par oui ou non')

export const number = (accepts: (value: number) => boolean = () => true, needs = 'il faut un nombre'): Check =>
  (data, at) => (isNumber(data) && accepts(data) ? undefined : fail(at, isNumber(data) ? needs : 'il faut un nombre'))

export const positive = number(RULES.size.accepts, RULES.size.needs)

export const count = number(RULES.count.accepts, RULES.count.needs)

export const choice = (...options: unknown[]): Check => (data, at) =>
  options.includes(data) ? undefined : fail(at, `il faut choisir parmi ${options.join(', ')}`)

export const orNull = (check: Check): Check => (data, at, found) =>
  data === null ? undefined : check(data, at, found)

export const list = (item: Check, least = 0, needs = 'il en manque'): Check => (data, at, found) => {
  if (!Array.isArray(data)) return fail(at, 'il faut une liste')
  if (data.length < least) return fail(at, needs)
  for (let i = 0; i < data.length; i++) {
    const problem = item(data[i], [...at, i], found)
    if (problem) return problem
  }
  return undefined
}

export const object = (required: Record<string, Check>, optional: Record<string, Check> = {}): Check =>
  (data, at, found) => {
    if (!isObject(data)) return fail(at, 'il faut un objet')
    for (const key of Object.keys(data)) {
      if (!Object.hasOwn(required, key) && !Object.hasOwn(optional, key)) return fail([...at, key], 'champ inconnu')
    }
    for (const [key, check] of Object.entries(required)) {
      if (!Object.hasOwn(data, key) || data[key] === undefined) return fail([...at, key], 'champ obligatoire')
      const problem = check(data[key], [...at, key], found)
      if (problem) return problem
    }
    for (const [key, check] of Object.entries(optional)) {
      const problem = data[key] === undefined ? undefined : check(data[key], [...at, key], found)
      if (problem) return problem
    }
    return undefined
  }

/** An object whose keys are the numbers of the sides of a shape. */
export const bySide = (sides: number, item: Check): Check => (data, at, found) => {
  if (!isObject(data)) return fail(at, 'il faut un objet')
  for (const key of Object.keys(data)) {
    const side = Number(key)
    if (String(side) !== key || !Number.isInteger(side) || side < 0 || side >= sides) return fail(at, "ce côté n'existe pas")
    const problem = item(data[key], [...at, side], found)
    if (problem) return problem
  }
  return undefined
}

/** Picks the checker that matches one field, such as `kind` or `type`. */
export const variant = (key: string, options: Record<string, Check>): Check => (data, at, found) => {
  if (!isObject(data)) return fail(at, 'il faut un objet')
  const name = data[key]
  const check = typeof name === 'string' && Object.hasOwn(options, name) ? options[name] : undefined
  return check ? check(data, at, found) : fail([...at, key], `il faut choisir parmi ${Object.keys(options).join(', ')}`)
}

export const ref = (collection: Collection, type?: ElementType): Check => (data, at, found) => {
  const problem = identifier(data, at, found)
  if (!problem) found.refs.push({ in: collection, id: data as Id, ...(type && { type }) })
  return problem
}

export const point: Check = (data, at) =>
  Array.isArray(data) && data.length === 2 && data.every(isNumber) ? undefined : fail(at, 'il faut deux coordonnées')

const path = (closed: boolean): Check => (data, at, found) => {
  const problem = object({ points: list(point) }, { bulges: anything, sources: list(object({ at: point, seen })) })(data, at, found)
  if (problem) return problem
  const { points, bulges } = data as Path
  const curved = isObject(bulges) && Object.values(bulges).some((bulge) => bulge !== 0)
  const least = closed && !curved ? 3 : 2
  if (points.length < least) return fail(at, `il faut au moins ${least} points`)
  for (let i = closed ? 0 : 1; i < points.length; i++) {
    const [a, b] = [points.at(i - 1), points[i]]
    if (a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < SAME_POINT) return fail(at, 'deux points qui se suivent sont confondus')
  }
  return bulges === undefined
    ? undefined
    : bySide(closed ? points.length : points.length - 1, number())(bulges, [...at, 'bulges'], found)
}

/** In metres. Far below what can be drawn or built. */
const SAME_POINT = 1e-4

export const line = path(false)

/** Closed by itself: the first point is not repeated at the end. */
export const outline: Check = (data, at, found) => {
  const problem = path(true)(data, at, found)
  if (problem) return problem
  const shape = data as Path
  if (crossesItself(shape)) return fail(at, 'il se croise lui-même')
  return Math.abs(areaOf(shape)) < SAME_POINT ** 2 ? fail(at, "il n'entoure aucune surface") : undefined
}

const origin = variant('kind', {
  written: object({ kind: anything, sheet: ref('sheets') }, { at: point, text }),
  measured: object({ kind: anything, sheet: ref('sheets'), precision: positive }, { at: point }),
  architect: object({ kind: anything }),
  request: object({ kind: anything, text: filled }),
})

const claim = (check: Check): Check => (data, at, found) => {
  const problem = check(data, at, found)
  if (!problem) found.claims.push({ at, data: data as Found['claims'][number]['data'] })
  return problem
}

export const printedArea = claim(object({ value: positive, origin }))

const certainty = number((v) => v >= 0 && v <= 1, 'il faut un nombre entre 0 et 1')

/** What Claude saw on a sheet: only the architect confirms it. */
export const seen = claim(variant('status', {
  proposed: object({ status: anything, origin, certainty }),
  confirmed: object({ status: anything, origin }),
}))

const candidates = list(claim(object({ value: number(), origin, certainty })), 1)

const valueShape = claim(variant('status', {
  unknown: object({ status: anything }, { candidates }),
  proposed: object({
    status: anything,
    value: number(),
    origin,
    certainty,
  }, { candidates }),
  confirmed: object({ status: anything, value: number(), origin }),
}))

export const value = (rule: Rule): Check => (data, at, found) => {
  const problem = valueShape(data, at, found)
  if (problem) return problem
  const { value: figure, candidates: others = [] } = data as { value?: number; candidates?: Candidate[] }
  const figures = [...(figure === undefined ? [] : [figure]), ...others.map((other) => other.value)]
  if (!figures.every(RULES[rule].accepts)) return fail(at, RULES[rule].needs)
  found.values.push({ at, param: data as Param, rule })
  return undefined
}

const follows = object({ global: ref('globals') })

export const param = (rule: Rule): Check => (data, at, found) => {
  if (!isObject(data) || !Object.hasOwn(data, 'global')) return value(rule)(data, at, found)
  const problem = follows(data, at, found)
  if (!problem) found.values.push({ at, param: data as Param, rule })
  return problem
}

export const height = object({ level: ref('levels') }, { offset: param('distance') })
