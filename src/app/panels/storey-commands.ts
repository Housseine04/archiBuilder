import { apply } from '../../core'
import { list, quoted } from '../../core/french'
import { usersOf } from '../../core/links'
import type { Command, Element, Id, Level, Point, Project, Storey } from '../../core/types'
import { clean, find, known } from '../../core/values'
import { storeyName } from '../projects/start'
import { given } from '../sharing'
import { addLevel, newId } from './value-commands'
import { kindsText } from './words'

/** From the lowest to the highest. */
export const storeysOf = (project: Project): Storey[] => Object.values(project.storeys).sort((a, b) => a.order - b.order)
const elementsOf = (project: Project, storey: Id): Element[] => Object.values(project.elements).filter((element) => element.storey === storey)

/** Where a storey ends: at the floor of the next one, or at the first level above it that no storey stands on. */
export function levelAbove(project: Project, storey: Storey): Level | null {
  const next = storeysOf(project).find(({ order }) => order > storey.order)
  if (next) return find(project.levels, next.level) ?? null
  const taken = new Set(Object.values(project.storeys).map(({ level }) => level))
  const free = Object.values(project.levels).filter(({ id }) => !taken.has(id))
  const floor = known(find(project.levels, storey.level)?.elevation)
  const higher = free.flatMap((level) => {
    const at = known(level.elevation)
    return at !== undefined && floor !== undefined && at > floor ? [{ level, at }] : []
  }).sort((a, b) => a.at - b.at)
  return higher[0]?.level ?? (free.length === 1 && known(free[0]!.elevation) === undefined ? free[0]! : null)
}

export function heightOfStorey(project: Project, storey: Storey): number | null {
  const [floor, top] = [known(find(project.levels, storey.level)?.elevation), known(levelAbove(project, storey)?.elevation)]
  return floor === undefined || top === undefined ? null : clean(top - floor)
}

/** The levels that follow a new height, so that the other storeys keep theirs: those above it, or those below for a basement. */
export function followingLevels(project: Project, storey: Storey): Level[] {
  const top = levelAbove(project, storey)
  if (!top) return []
  const isBasement = storey.order < 0
  const from = isBasement ? find(project.levels, storey.level)! : top
  const at = known(from.elevation)
  const others = Object.values(project.levels).filter(({ id, elevation }) => {
    const height = known(elevation)
    return id !== from.id && at !== undefined && height !== undefined && (isBasement ? height < at : height > at)
  })
  return [from, ...others.sort((a, b) => known(a.elevation)! - known(b.elevation)!)]
}

/** Gives a storey its height, or says in French which level has to be known first. */
export function giveHeight(project: Project, storey: Storey, height: number): Command[] | string {
  const [floor, top] = [find(project.levels, storey.level)!, levelAbove(project, storey)]
  if (!top) return "Il n'y a pas de niveau au-dessus de cet étage. Ajoutez-le d'abord."
  const isBasement = storey.order < 0
  const [fixed, first] = isBasement ? [top, floor] : [floor, top]
  const from = known(fixed.elevation)
  if (from === undefined) return `Donnez d'abord la hauteur du niveau ${quoted(fixed.name)}.`
  const wanted = clean(isBasement ? from - height : from + height)
  const before = known(first.elevation)
  return followingLevels(project, storey).map((level): Command => {
    const to = level.id === first.id || before === undefined ? wanted : clean(known(level.elevation)! + wanted - before)
    return { do: 'set', in: 'levels', id: level.id, field: ['elevation'], to: given(to) }
  })
}

export interface NewStorey {
  side: 'above' | 'below'
  name: string
  /** From its floor to the next one, or to the top of the roof. Null when it is not known yet. */
  height: number | null
  /** The roof of the building goes on top of the new storey. */
  liftsRoof: boolean
  /** The storey whose elements are repeated. */
  copies: Id | null
}

/** What the new storey would be called. */
export function nextName(project: Project, side: NewStorey['side']): string {
  const storeys = storeysOf(project)
  return storeyName(side === 'above' ? (storeys.at(-1)?.order ?? -1) + 1 : (storeys[0]?.order ?? 0) - 1)
}

/** The roofs that end the building now. */
export function roofsToLift(project: Project): Id[] {
  const last = storeysOf(project).at(-1)
  const top = last && levelAbove(project, last)
  return Object.values(project.elements).flatMap((element) => (element.type === 'roof' && top && element.top.level === top.id ? [element.id] : []))
}

/**
 * Adds a storey at the top or at the bottom. At the top it stands on the level where the building ends, which takes its name,
 * and a new level ends the building. Nothing that is already drawn moves, except the roof when it is asked.
 */
export function addStorey(project: Project, { side, name, height, liftsRoof, copies }: NewStorey): Command[] {
  const storeys = storeysOf(project)
  const id = newId()
  const level = (on: Id, name: string, elevation: number | undefined) => addLevel(on, name, elevation === undefined ? null : clean(elevation))
  const storey = (order: number, on: Id): Command => ({ do: 'add', to: 'storeys', entry: { id, name, order, level: on } })
  const source = find(project.storeys, copies ?? '')

  if (side === 'below' || storeys.length === 0) {
    const first = storeys[0]
    const above = first && known(find(project.levels, first.level)?.elevation)
    const on = newId()
    // The ground floor is where heights are counted from.
    const elevation = first ? (above === undefined || height === null ? undefined : above - height) : 0
    const end = first ? [] : [level(newId(), 'Toiture', height ?? undefined)]
    return [
      level(on, name, elevation), ...end, storey(first ? first.order - 1 : 0, on),
      ...(source ? copyStorey(project, source.id, id, { levels: levelsLike(project, source, first!.level) }) : []),
    ]
  }
  const last = storeys.at(-1)!
  const top = levelAbove(project, last)
  const end = { id: newId(), name: top?.name ?? 'Toiture' }
  const from = known(top?.elevation)
  const on = top?.id ?? newId()
  const lifted = liftsRoof ? roofsToLift(project) : []
  return [
    top ? { do: 'set', in: 'levels', id: top.id, field: ['name'], to: name } : level(on, name, undefined),
    level(end.id, end.name, from === undefined || height === null ? undefined : from + height),
    storey(last.order + 1, on),
    ...lifted.flatMap((roof): Command[] => [
      { do: 'set', in: 'elements', id: roof, field: ['storey'], to: id },
      { do: 'set', in: 'elements', id: roof, field: ['top', 'level'], to: end.id },
    ]),
    ...(source ? copyStorey(project, source.id, id, { without: lifted, levels: levelsLike(project, source, end.id) }) : []),
  ]
}

/** What goes up to the end of a storey goes up to the end of its copy. */
function levelsLike(project: Project, source: Storey, end: Id): Record<Id, Id> {
  const own = levelAbove(project, source)
  return own ? { [own.id]: end } : {}
}

const ENDS = ['base', 'top', 'from', 'to'] as const
const levelAt = (element: Element, end: (typeof ENDS)[number]): Id | undefined => (element as Partial<Record<typeof end, { level: Id }>>)[end]?.level

interface CopyOptions {
  /** Elements that stay out of the copy. */
  without?: readonly Id[]
  /** The level that the copies follow instead of one of the source, where the architect chose it. */
  levels?: Readonly<Record<Id, Id>>
}

/**
 * Repeats a storey on another one. The core finds the matching levels by itself when they are certain. For the others, what
 * follows them stands on the floor while it is copied, then goes back, and its copy takes the chosen level.
 */
export function copyStorey(project: Project, from: Id, to: Id, { without = [], levels = {} }: CopyOptions = {}): Command[] {
  const copied = elementsOf(project, from).filter(({ id }) => !without.includes(id))
  const ids = Object.fromEntries(copied.map(({ id }) => [id, newId()]))
  const set = (id: Id, end: string, level: Id): Command => ({ do: 'set', in: 'elements', id, field: [end, 'level'], to: level })
  const chosen = copied.flatMap((element) => ENDS.flatMap((end) => {
    const own = levelAt(element, end)
    const level = own === undefined ? undefined : find(levels, own)
    return own === undefined || level === undefined ? [] : [{ id: element.id, end, own, level }]
  }))
  const floor = find(project.storeys, from)!.level
  return [
    ...chosen.map(({ id, end }) => set(id, end, floor)),
    { do: 'copy-storey', from, to, ids },
    ...chosen.flatMap(({ id, end, own, level }) => [set(id, end, own), set(ids[id]!, end, level)]),
  ]
}

/** The levels followed by the elements of a storey that have no certain counterpart for its copy: the architect chooses one. */
export function levelsToChoose(project: Project, from: Id, to: Id): Level[] {
  const used = new Set(elementsOf(project, from).flatMap((element) => ENDS.flatMap((end) => levelAt(element, end) ?? [])))
  const outline = { points: [[0, 0], [1, 0], [0, 1]] as Point[] }
  return [...used].flatMap((level) => {
    // The core alone knows what is certain, so it is asked with something that stands on this level.
    const probe: Element = { id: 'probe', type: 'lift', storey: from, outline, base: { level }, top: { level } }
    const answer = apply({ ...project, elements: { probe } }, [{ do: 'copy-storey', from, to, ids: { probe: 'copy' } }], 'architect')
    return answer.ok ? [] : [find(project.levels, level)!]
  })
}

/** Removes a storey with everything on it, and its level when nothing else needs it. */
export function removeStorey(project: Project, { id, level }: Storey): Command[] {
  const own = elementsOf(project, id)
  const ids = new Set(own.map((element) => element.id))
  const isFree = usersOf(project, 'levels', level).every((user) => user.id === id || ids.has(user.id))
  return [
    // An opening leaves with its wall.
    ...own.filter(({ type }) => type !== 'opening').map((element): Command => ({ do: 'remove', from: 'elements', id: element.id })),
    { do: 'remove', from: 'storeys', id },
    ...(isFree ? [{ do: 'remove', from: 'levels', id: level } satisfies Command] : []),
  ]
}

/** What a storey holds, or null when it is empty. */
export const contentsText = (project: Project, storey: Id): string | null => kindsText(elementsOf(project, storey))

export const levelNames = (levels: readonly Level[]) => list(levels.map(({ name }) => name))
