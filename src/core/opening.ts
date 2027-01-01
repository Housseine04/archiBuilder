import { figure, height, isObject, LIMITS, list, param, ref } from './check'
import type { Check } from './check'
import { fieldName } from './french'
import type { Opening, Project } from './types'
import { clean, find, heightOf, resolve } from './values'

const dividers = list(param('size'), 1, 'il en manque', LIMITS.count)

/** How the glass of an opening is divided. */
export const panes = { panels: figure('count'), mullions: dividers, transoms: dividers, finish: ref('finishes') }

/** Equal panels and uprights placed one by one would say two things. */
export const dividedOnce = (check: Check): Check => (data, at, found) =>
  check(data, at, found) ?? (isObject(data) && data.panels !== undefined && data.mullions !== undefined
    ? `${fieldName([...at, 'mullions'])} : enlevez d'abord le nombre de vantaux égaux`
    : undefined)

/** A height of its own, or the level that takes its place. The height is then kept, and nobody asks for it while it is unknown. */
export const heightOr = (own: Check, level: unknown): Check =>
  level === undefined ? own : (data, at, found) => own(data, at, { ...found, values: [] })

export const levels = { sillAt: height, headAt: height }

/** The bottom of an opening above the base of its wall, and its height, whether they are its own or follow a level. */
export function sizesOf(project: Project, { wall, sill, height: tall, sillAt, headAt }: Opening): { sill: number | undefined; height: number | undefined } {
  const holder = find(project.elements, wall)
  const base = holder?.type === 'wall' ? heightOf(project, holder.base) : undefined
  const above = (level: typeof sillAt & object) => minus(heightOf(project, level), base)
  const low = sillAt ? above(sillAt) : resolve(project, sill)
  return { sill: low, height: headAt ? minus(above(headAt), low) : resolve(project, tall) }
}

const minus = (a: number | undefined, b: number | undefined) => (a === undefined || b === undefined ? undefined : clean(a - b))
