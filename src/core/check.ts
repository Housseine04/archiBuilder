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
  excesses: Excess[]
}

/** Something that makes sense but goes beyond one of LIMITS. Nobody can write it any more, and a project that already has it still opens. */
export interface Excess {
  at: Field
  problem: string
  /** How far it goes, so that it can only come back. */
  far: number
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
  /** Of one stroke of the Pencil. */
  stroke: 10_000,
  layers: 30,
  /** Other figures found for one value. */
  candidates: 50,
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

/** Says why a number makes no sense, if that is so. */
type Sense = (value: number) => string | undefined
/** Says how a number goes too far, if it does, and whether nothing can be made of it any more. */
type Reach = (value: number) => (Omit<Excess, 'at'> & { isEndless: boolean }) | undefined

/** Times its limit. A length typed in millimetres still opens, to be corrected. What is counted is drawn one by one, and nobody types a list. */
export const BEARABLE = { length: 100, count: 10, list: 2 } as const

export const over = (far: number, most: number, problem: string, bearable: number = BEARABLE.length) =>
  (far > most ? { far, problem, isEndless: most > 0 && far > most * bearable } : undefined)

const aboveZero: Sense = (value) => (value > 0 ? undefined : 'il faut une valeur supérieure à zéro')
const between0And = (most: number): Sense => (value) => (value > 0 && value < most ? undefined : `il faut un angle entre 0 et ${most} degrés`)
const upTo = (most: number): Reach => (value) => over(-value, -SAME_POINT, 'il faut 0,1 mm au moins') ?? over(value, most, `il faut ${grouped(most)} m au plus`)
const within = (most: number): Reach => (value) => over(Math.abs(value), most, `il faut une valeur entre −${grouped(most)} et ${grouped(most)} m`)
const anywhere = () => undefined

function ruled(unit: GlobalValue['unit'], own: Sense, reach: Reach = anywhere) {
  const sense: Sense = (value) => own(value) ?? endless(reach(value))
  return { unit, sense, reach, problem: (value: number) => sense(value) ?? reach(value)?.problem }
}

const endless = (excess: ReturnType<Reach>) => (excess?.isEndless ? excess.problem : undefined)

export type Rule = 'size' | 'thickness' | 'distance' | 'altitude' | 'slope' | 'angle' | 'direction' | 'count'

/** `problem` says why a number cannot be written. Of a number that is already there, only `sense` is asked. */
export const RULES: Record<Rule, ReturnType<typeof ruled>> = {
  size: ruled('m', aboveZero, upTo(LIMITS.size)),
  thickness: ruled('m', aboveZero, upTo(LIMITS.thickness)),
  distance: ruled('m', anywhere, within(LIMITS.distance)),
  altitude: ruled('m', anywhere, within(LIMITS.altitude)),
  slope: ruled('deg', between0And(90)),
  angle: ruled('deg', between0And(180)),
  direction: ruled('deg', anywhere),
  count: ruled(
    'count', (value) => (Number.isInteger(value) && value > 0 ? undefined : 'il faut un nombre entier supérieur à zéro'),
    (value) => over(value, LIMITS.count, `il faut ${LIMITS.count} au plus`, BEARABLE.count),
  ),
}

export const FORBIDDEN_NAMES = new Set<unknown>(['__proto__', 'constructor', 'prototype'])

export const fail = (at: Field, problem: string) => `${fieldName(at)} : ${problem}`

export function isObject(data: unknown): data is Record<string, unknown> {
  return typeof data === 'object' && data !== null && !Array.isArray(data)
}

/** Keeps what goes too far, and gives the problem when it is without end. */
function note(found: Found, at: Field, excess: ReturnType<Reach>): string | undefined {
  if (!excess) return undefined
  const { far, problem, isEndless } = excess
  found.excesses.push({ at, problem, far })
  return isEndless ? fail(at, problem) : undefined
}

/** The first thing that goes further than what was there. What was already too far may stay, and come back. */
export function newExcess(before: readonly Excess[], after: readonly Excess[]): string | undefined {
  const left = [...before]
  const added = new Set(after.toSorted((a, b) => b.far - a.far).filter((one) => {
    const same = left.findIndex((other) => other.far >= one.far && said(other) === said(one))
    if (same >= 0) left.splice(same, 1)
    return same < 0
  }))
  const first = after.find((one) => added.has(one))
  return first && said(first)
}

const said = ({ at, problem }: Excess) => fail(at, problem)

const isNumber = (data: unknown): data is number => typeof data === 'number' && Number.isFinite(data)

export const anything: Check = () => undefined

export const text: Check = (data, at, found) => {
  if (typeof data !== 'string') return fail(at, 'il faut un texte')
  return note(found, at, over(data.length, LIMITS.characters, `il faut ${grouped(LIMITS.characters)} caractères au plus`))
}

export const filled: Check = (data, at, found) =>
  typeof data === 'string' && data.trim() !== '' ? text(data, at, found) : fail(at, 'il faut un texte non vide')

/** Ids are joined with ':', '/' and '#' to name questions, warnings and outputs, so they contain none of these. */
export const identifier: Check = (data, at) =>
  typeof data === 'string' && data.length <= LIMITS.identifier && /^[\w.-]+$/.test(data) && !FORBIDDEN_NAMES.has(data) ? undefined : fail(at, 'identifiant non valable')

export const flag: Check = (data, at) =>
  typeof data === 'boolean' ? undefined : fail(at, 'il faut répondre par oui ou non')

const judged = (sense: Sense, reach: Reach = anywhere): Check => (data, at, found) => {
  const problem = isNumber(data) ? sense(data) : 'il faut un nombre'
  return problem ? fail(at, problem) : note(found, at, reach(data as number))
}

export const number = (accepts: (value: number) => boolean = () => true, needs = 'il faut un nombre', reach?: Reach): Check =>
  judged((value) => (accepts(value) ? undefined : needs), reach)

const spread = (least: number, most: number) => `il faut un nombre entre ${grouped(least)} et ${grouped(most)}`

export const between = (least: number, most: number): Check => number((v) => v >= least && v <= most, spread(least, most))

export const positive = (most: number): Check => judged(aboveZero, (v) => over(v, most, `il faut ${grouped(most)} au plus`))

/** A number that is always known, where the same rule holds. */
export const figure = (rule: Rule): Check => judged(RULES[rule].sense, RULES[rule].reach)

export const choice = (...options: unknown[]): Check => (data, at) =>
  options.includes(data) ? undefined : fail(at, `il faut choisir parmi ${options.join(', ')}`)

export const orNull = (check: Check): Check => (data, at, found) =>
  data === null ? undefined : check(data, at, found)

export const list = (item: Check, least = 0, needs = 'il en manque', most = Infinity): Check => (data, at, found) => {
  if (!Array.isArray(data)) return fail(at, 'il faut une liste')
  if (data.length < least) return fail(at, needs)
  const tooLong = note(found, at, over(data.length, most, `il en faut ${most} au plus`, BEARABLE.list))
  if (tooLong) return tooLong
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

const pair = (most: number, needs: string): Check => (data, at, found) => {
  if (!Array.isArray(data) || data.length !== 2 || !data.every(isNumber)) return fail(at, 'il faut deux coordonnées')
  return note(found, at, over(Math.max(...data.map(Math.abs)), most, needs))
}

/** In the axes of the project. */
export const point = pair(LIMITS.distance, `il faut des coordonnées entre −${grouped(LIMITS.distance)} et ${grouped(LIMITS.distance)} m`)

/** In the pixels of a sheet. Also where its corner lies, in metres: a site plan goes far beyond the building. */
export const pixel = pair(LIMITS.pixels, 'il faut un point de la feuille')

const chord = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

const bulge = judged(anywhere, (v) => over(Math.abs(v), LIMITS.bulge, spread(-LIMITS.bulge, LIMITS.bulge)))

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
  const ends = [...at, 'bulges']
  const unfit = bySide(closed ? points.length : points.length - 1, bulge)(bulges, ends, found)
  if (unfit) return unfit
  const aside = Object.entries(bulges).map(([i, bulge]) => Math.abs(bulge) * chord(points[Number(i)]!, points[(Number(i) + 1) % points.length]!) / 2)
  return note(found, ends, over(Math.max(0, ...aside), LIMITS.size, "la courbe s'éloigne trop"))
}

export const line = path(false)

/** Closed by itself: the first point is not repeated at the end. */
export const outline: Check = (data, at, found) => {
  const problem = path(true)(data, at, found)
  if (problem) return problem
  const shape = data as Path
  // Each side is compared with all the others: an outline without end would take a time without end.
  if (shape.points.length <= LIMITS.points && crossesItself(shape)) return fail(at, 'il se croise lui-même')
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

const candidates = list(claim(object({ value: number(), origin, certainty })), 1, 'il en manque', LIMITS.candidates)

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
  for (const one of [...(figure === undefined ? [] : [figure]), ...others.map((other) => other.value)]) {
    const unfit = RULES[rule].sense(one)
    if (unfit) return fail(at, unfit)
    note(found, at, RULES[rule].reach(one))
  }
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
