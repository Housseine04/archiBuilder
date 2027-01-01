import { fieldName, grouped } from './french'
import { areaOf, crossesItself } from './geometry'
import type { Candidate, Collection, ElementType, Field, GlobalValue, Id, Origin, Param, Path, Point } from './types'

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

/**
 * Far beyond any building. They keep a slip of the finger, or a figure misread on a sheet, from asking for a volume or a drawing without end.
 * The sample villa still has all its drawings with one thing at each of these sizes.
 */
export const LIMITS = {
  /** In metres from the origin, in plan and in height. */
  distance: 1000,
  size: 100,
  /** Of one layer. */
  thickness: 10,
  /** Above the sea. */
  altitude: 10_000,
  /** In square metres, as printed on a sheet. */
  area: 1_000_000,
  /** Steps, leaves of a window, storeys. */
  count: 500,
  points: 300,
  layers: 30,
  holes: 100,
  /** How far a curved side leaves its chord, where 1 is half a circle. In metres, `size` holds. */
  bulge: 10,
  /** Times its own size. */
  enlarged: 100,
  /** From the edge of a picture. */
  pixels: 1_000_000,
  characters: 1000,
  identifier: 200,
} as const

/** In metres. Far below what can be drawn or built. */
const SAME_POINT = 1e-4

const upTo = (most: number, unit: string) => (value: number) => {
  if (value <= 0) return 'il faut une valeur supérieure à zéro'
  if (value < SAME_POINT) return 'il faut 0,1 mm au moins'
  return value > most ? `il faut ${grouped(most)} ${unit} au plus` : undefined
}

const within = (most: number) => (value: number) =>
  Math.abs(value) > most ? `il faut une valeur entre −${grouped(most)} et ${grouped(most)} m` : undefined

export type Rule = 'size' | 'thickness' | 'distance' | 'altitude' | 'slope' | 'angle' | 'direction' | 'count'

/** `problem` says why a number does not suit. */
export const RULES: Record<Rule, { unit: GlobalValue['unit']; problem(value: number): string | undefined }> = {
  size: { unit: 'm', problem: upTo(LIMITS.size, 'm') },
  thickness: { unit: 'm', problem: upTo(LIMITS.thickness, 'm') },
  distance: { unit: 'm', problem: within(LIMITS.distance) },
  altitude: { unit: 'm', problem: within(LIMITS.altitude) },
  slope: { unit: 'deg', problem: (v) => (v > 0 && v < 90 ? undefined : 'il faut un angle entre 0 et 90 degrés') },
  angle: { unit: 'deg', problem: (v) => (v > 0 && v < 180 ? undefined : 'il faut un angle entre 0 et 180 degrés') },
  direction: { unit: 'deg', problem: () => undefined },
  count: {
    unit: 'count',
    problem: (v) => (Number.isInteger(v) && v > 0 ? v > LIMITS.count ? `il faut ${LIMITS.count} au plus` : undefined : 'il faut un nombre entier supérieur à zéro'),
  },
}

export const FORBIDDEN_NAMES = new Set<unknown>(['__proto__', 'constructor', 'prototype'])

const fail = (at: Field, problem: string) => `${fieldName(at)} : ${problem}`

export function isObject(data: unknown): data is Record<string, unknown> {
  return typeof data === 'object' && data !== null && !Array.isArray(data)
}

const isNumber = (data: unknown): data is number => typeof data === 'number' && Number.isFinite(data)

export const anything: Check = () => undefined

export const text: Check = (data, at) => {
  if (typeof data !== 'string') return fail(at, 'il faut un texte')
  return data.length > LIMITS.characters ? fail(at, `il faut ${grouped(LIMITS.characters)} caractères au plus`) : undefined
}

export const filled: Check = (data, at, found) =>
  typeof data === 'string' && data.trim() !== '' ? text(data, at, found) : fail(at, 'il faut un texte non vide')

/** Ids are joined with ':', '/' and '#' to name questions, warnings and outputs, so they contain none of these. */
export const identifier: Check = (data, at) =>
  typeof data === 'string' && data.length <= LIMITS.identifier && /^[\w.-]+$/.test(data) && !FORBIDDEN_NAMES.has(data) ? undefined : fail(at, 'identifiant non valable')

export const flag: Check = (data, at) =>
  typeof data === 'boolean' ? undefined : fail(at, 'il faut répondre par oui ou non')

const judged = (problemOf: (value: number) => string | undefined): Check => (data, at) => {
  const problem = isNumber(data) ? problemOf(data) : 'il faut un nombre'
  return problem && fail(at, problem)
}

export const number = (accepts: (value: number) => boolean = () => true, needs = 'il faut un nombre'): Check =>
  judged((value) => (accepts(value) ? undefined : needs))

export const between = (least: number, most: number): Check =>
  number((v) => v >= least && v <= most, `il faut un nombre entre ${grouped(least)} et ${grouped(most)}`)

export const positive = (most: number): Check =>
  judged((v) => (v <= 0 ? 'il faut une valeur supérieure à zéro' : v > most ? `il faut ${grouped(most)} au plus` : undefined))

/** A number that is always known, where the same rule holds. */
export const figure = (rule: Rule): Check => judged(RULES[rule].problem)

export const choice = (...options: unknown[]): Check => (data, at) =>
  options.includes(data) ? undefined : fail(at, `il faut choisir parmi ${options.join(', ')}`)

export const orNull = (check: Check): Check => (data, at, found) =>
  data === null ? undefined : check(data, at, found)

export const list = (item: Check, least = 0, needs = 'il en manque', most = Infinity): Check => (data, at, found) => {
  if (!Array.isArray(data)) return fail(at, 'il faut une liste')
  if (data.length < least) return fail(at, needs)
  if (data.length > most) return fail(at, `il en faut ${most} au plus`)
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

const pair = (most: number, needs: string): Check => (data, at) => {
  if (!Array.isArray(data) || data.length !== 2 || !data.every(isNumber)) return fail(at, 'il faut deux coordonnées')
  return data.some((v) => Math.abs(v) > most) ? fail(at, needs) : undefined
}

/** In the axes of the project. */
export const point = pair(LIMITS.distance, `il faut des coordonnées entre −${grouped(LIMITS.distance)} et ${grouped(LIMITS.distance)} m`)

/** In the pixels of a sheet. Also where its corner lies, in metres: a site plan goes far beyond the building. */
export const pixel = pair(LIMITS.pixels, 'il faut un point de la feuille')

const chord = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

const path = (closed: boolean): Check => (data, at, found) => {
  const problem = object({ points: list(point, 0, '', LIMITS.points) }, { bulges: anything, sources: list(object({ at: point, seen }), 0, '', LIMITS.points) })(data, at, found)
  if (problem) return problem
  const { points, bulges } = data as Path
  const curved = isObject(bulges) && Object.values(bulges).some((bulge) => bulge !== 0)
  const least = closed && !curved ? 3 : 2
  if (points.length < least) return fail(at, `il faut au moins ${least} points`)
  for (let i = closed ? 0 : 1; i < points.length; i++) {
    const [a, b] = [points.at(i - 1), points[i]]
    if (a && b && chord(a, b) < SAME_POINT) return fail(at, 'deux points qui se suivent sont confondus')
  }
  if (bulges === undefined) return undefined
  return bySide(closed ? points.length : points.length - 1, between(-LIMITS.bulge, LIMITS.bulge))(bulges, [...at, 'bulges'], found)
    ?? (Object.entries(bulges).some(([i, bulge]) => Math.abs(bulge) * chord(points[Number(i)]!, points[(Number(i) + 1) % points.length]!) / 2 > LIMITS.size)
      ? fail([...at, 'bulges'], "la courbe s'éloigne trop")
      : undefined)
}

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
  written: object({ kind: anything, sheet: ref('sheets') }, { at: pixel, text }),
  measured: object({ kind: anything, sheet: ref('sheets'), precision: positive(LIMITS.distance) }, { at: pixel }),
  architect: object({ kind: anything }),
  request: object({ kind: anything, text: filled }),
})

const claim = (check: Check): Check => (data, at, found) => {
  const problem = check(data, at, found)
  if (!problem) found.claims.push({ at, data: data as Found['claims'][number]['data'] })
  return problem
}

export const printedArea = claim(object({ value: positive(LIMITS.area), origin }))

const certainty = between(0, 1)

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
  const unfit = [...(figure === undefined ? [] : [figure]), ...others.map((other) => other.value)].flatMap((one) => RULES[rule].problem(one) ?? [])[0]
  if (unfit) return fail(at, unfit)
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
