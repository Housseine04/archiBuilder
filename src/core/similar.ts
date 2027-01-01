import { elementName, nounOf, of } from './french'
import type { Noun } from './french'
import { fieldOf } from './put'
import { roofValueName } from './roof'
import type { Element, Field, Height, Project } from './types'
import { find } from './values'

const STYLES = { bars: 'à barreaux', glass: 'en verre', solid: 'pleins' }

/** What an element has in common with others, and how they are called together. */
export function similarTo(project: Project, element: Element): { key: string; word: Noun } {
  const word = nounOf(element)
  if (element.type === 'railing') {
    const style = element.style === 'solid' ? 'plein' : STYLES[element.style]
    return { key: `railing.${element.style}`, word: { one: `${word.one} ${style}`, many: `${word.many} ${STYLES[element.style]}` } }
  }
  if (element.type !== 'wall' && element.type !== 'opening') return { key: element.type, word }
  const wall = element.type === 'wall' ? element : find(project.elements, element.wall)
  const isExternal = wall?.type === 'wall' && wall.external
  const kind = element.type === 'wall' ? 'wall' : element.kind
  const side = `${isExternal ? 'extérieur' : 'intérieur'}${word.feminine ? 'e' : ''}`
  return {
    key: `${kind}.${isExternal ? 'external' : 'internal'}`,
    word: { ...word, one: `${word.one} ${side}`, many: `${word.many} ${side}s` },
  }
}

/** Without a name of its own, an element is told apart by what is said of a group, and an opening by its wall. */
export function nameOf(project: Project, element: Element): string {
  if (element.name) return elementName(project, element)
  const { word } = similarTo(project, element)
  const wall = element.type === 'opening' ? find(project.elements, element.wall) : undefined
  return wall?.name
    ? `${word.feminine ? 'une' : 'un'} ${word.one} ${of(elementName(project, wall))}`
    : elementName(project, element, word)
}

/** Sizes that similar elements share. All the other values say where or how one element is made. */
const SHARED = new Set(['width', 'height', 'sill', 'thickness', 'depth', 'base', 'top', 'from', 'to', 'sillAt', 'headAt', 'upper', 'cap', 'ledge'])

/** Values with the same key are asked together. */
export function groupOf(project: Project, element: Element, at: Field): string {
  const name = String(at[0])
  if (name === 'slopes') return `elements:${element.id}:slopes`
  if (!SHARED.has(name) || (element.type === 'roof' && roofValueName(element, at))) return `elements:${element.id}:${at.join('.')}`
  const level = at.at(-1) === 'offset' ? `:${levelOf(element, at)}` : ''
  return `${similarTo(project, element).key}:${at.join('.')}${level}`
}

/** The level from which an offset is counted. */
export const levelOf = (element: Element, at: Field) => (fieldOf(element, at.slice(0, -1)) as Height).level
