import type { Rule } from '../../core/check'
import { fieldOf } from '../../core/put'
import type { Command, Element, Field, Param, Project } from '../../core/types'
import { resolve } from '../../core/values'
import { common, type Some } from '../panels/common'

/** Runs commands as one step to undo. Gives the reason in French when they are refused, or null. */
export type Run = (label: string, commands: Command[]) => string | null

/** A value of some elements, as the page that shares it takes it. */
export interface OpenedValue {
  places: Some<{ in: 'elements' | 'assemblies'; id: string }>
  field: Field
  label: string
  rule: Rule
}

/** All that a screen of this folder is given: it knows nothing else of the app. */
export interface Detail<E extends Element = Element> {
  project: Project
  run: Run
  elements: Some<E>
  /** Opens what there is to know about a value, such as who shares it. Its name is then a button. */
  onOpen?: ((value: OpenedValue) => void) | undefined
}

/** What the same field holds in several elements: one parameter, nothing, or `null` when they differ. */
export const paramAt = (elements: Some<Element>, field: Field): { value: Param | undefined } | null =>
  common(elements, (element) => fieldOf(element, field) as Param | undefined)

/** Whether a value is there and waits for its figure. */
export const isOpen = (project: Project, param: Param | undefined): boolean => param !== undefined && resolve(project, param) === undefined
