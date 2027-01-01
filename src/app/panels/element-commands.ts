<<<<<<< ours
import { elementName, nounOf, quoted, the, type Noun } from '../../core/french'
=======
import { elementName, nounOf, quoted } from '../../core/french'
>>>>>>> theirs
import { contentsOf } from '../../core/shape'
import type { Rule } from '../../core/check'
import { levelAbove } from '../../core/storeys'
import type { Command, Element, Field, Height, Id, Opening, Project, Storey, Wall } from '../../core/types'
import { find, groupBy } from '../../core/values'
import { commandsFor } from '../../edit/change'
import { reversed } from '../../edit/openings'
import { setAll, type Some } from './common'
import type { Place } from './value-commands'
import { kindsText } from './words'

/** The heights of an element, from the top down, as one reads a section. */
export const ENDS = ['to', 'from', 'top', 'base'] as const
export type End = (typeof ENDS)[number]

export const heightAt = (element: Element, end: End): Height | undefined => (element as Partial<Record<End, Height>>)[end]

export const placesOf = (elements: Some<Element>): Some<Place> => elements.map(({ id }): Place => ({ in: 'elements', id })) as unknown as Some<Place>

/** The values that stand in every one of these elements, without the distances to a level. */
export function sharedValues(elements: Some<Element>): Array<{ at: Field; rule: Rule }> {
  const [first, ...others] = elements.map((element) => contentsOf('elements', element).values)
  return first!.filter(({ at }) => at.at(-1) !== 'offset' && others.every((values) => values.some((one) => one.at.join() === at.join()))).map(({ at, rule }) => ({ at, rule }))
}

/** Turns windows into doors, and so on. What the new kind does not have goes away. How a new door opens is not known: it is chosen. */
export function toKind(openings: readonly Opening[], kind: Opening['kind']): Command[] {
  return openings.flatMap((opening) => [
    ...setAll('elements', [opening], ['kind'], kind),
    ...(kind === 'door' ? [] : setAll('elements', [opening], ['leaf'], null)),
    ...(kind === 'door' || kind === 'void' ? setAll('elements', [opening], ['panels'], null) : []),
    ...(kind === 'void' ? (['mullions', 'transoms'] as const).flatMap((field) => setAll('elements', [opening], [field], null)) : []),
  ])
}

/** The same wall, at the same place, with its layers the other way round: what was inside looks outside. */
export function turnRound(project: Project, wall: Wall): Command[] {
  const openings = Object.values(project.elements).filter((element): element is Opening => element.type === 'opening' && element.wall === wall.id)
  return commandsFor(project, reversed(project, wall, openings))
}

/** Takes elements to another storey: what stood on the floor stands on the new one, what reached the next storey reaches the one above. */
export function toStorey(project: Project, elements: readonly Element[], to: Storey): Command[] | string {
  const commands: Command[] = []
  for (const element of elements) {
    const from = find(project.storeys, element.storey)!
    // An opening follows its wall.
    if (from.id === to.id || element.type === 'opening') continue
    const levels = new Map([[levelAbove(project, from)?.id, levelAbove(project, to)?.id], [from.level, to.level]])
    commands.push(...setAll('elements', [element], ['storey'], to.id))
    for (const end of ENDS) {
      const level = heightAt(element, end)?.level
      if (level === undefined) continue
      const next = levels.get(level)
      if (next === undefined) return `Le niveau ${quoted(find(project.levels, level)!.name)}, que suit ${elementName(project, element)}, n'a pas d'équivalent certain à l'étage ${quoted(to.name)}. Choisissez-lui d'abord un autre niveau.`
      commands.push(...setAll('elements', [element], [end, 'level'], next))
    }
  }
  return commands
}

const openingsIn = (project: Project, elements: readonly Element[]): Element[] => {
  const ids = new Set(elements.map(({ id }) => id))
  return Object.values(project.elements).filter((element) => element.type === 'opening' && ids.has(element.wall) && !ids.has(element.id))
}

/** What goes away with walls: their openings. Null when nothing does. */
export const goesWith = (project: Project, elements: readonly Element[]): string | null => kindsText(openingsIn(project, elements))

export function removeAll(elements: readonly Element[]): Command[] {
  const ids = new Set(elements.map(({ id }) => id))
  // The core takes the openings of a wall away with it.
  return elements.flatMap((element): Command[] => (element.type === 'opening' && ids.has(element.wall) ? [] : [{ do: 'remove', from: 'elements', id: element.id }]))
}

const OUTER: Noun = { one: 'mur extérieur', many: 'murs extérieurs' }
const INNER: Noun = { one: 'mur intérieur', many: 'murs intérieurs' }

/** What a selection is made of, when it has several kinds of things: one goes on with one of them. External walls are told from the others. */
export function kindsIn(elements: Some<Element>): Array<{ name: string; ids: Id[] }> {
  const kindOf = (element: Element) => (element.type === 'wall' ? (element.external ? OUTER : INNER) : nounOf(element))
  const kinds = [...groupBy(elements, kindOf)]
  return kinds.length < 2 ? [] : kinds.map(([noun, own]) => ({ name: own.length > 1 ? `les ${own.length} ${noun.many}` : the(noun), ids: own.map(({ id }) => id) }))
}

/** The elements of the same kind, on the storeys of these ones or everywhere, these ones first. */
export function alike(project: Project, elements: Some<Element>, where: 'storey' | 'all'): Id[] {
  const kindOf = (element: Element) => nounOf(element).one
  const own = elements.map(({ id }) => id)
  const kinds = new Set(elements.map(kindOf))
  const storeys = new Set(elements.map(({ storey }) => storey))
  const others = Object.values(project.elements).filter((element) => kinds.has(kindOf(element)) && (where === 'all' || storeys.has(element.storey)) && !own.includes(element.id))
  return [...own, ...others.map(({ id }) => id)]
}
