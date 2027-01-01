import type { Command, Element, Id, Project, SectionLine, Value } from '../core/types'
import { clean, find } from '../core/values'

/** What the hand or a typed figure gives. */
export const given = (value: number): Value => ({ status: 'confirmed', value: clean(value), origin: { kind: 'architect' } })

const LETTERS = 'abcdefghijkmnpqrstuvwxyz23456789'

/** Names nothing else in the project, and nothing that was made since the project was last seen. */
export function createIds(): (project: Project, kind: string) => Id {
  const taken = new Set<Id>()
  return (project, kind) => {
    for (;;) {
      const id = `${kind}-${Array.from({ length: 5 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('')}`
      if (taken.has(id) || find(project.elements, id) || find(project.sections, id)) continue
      taken.add(id)
      return id
    }
  }
}

const isSame = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

/** The commands that turn the elements of a project into these ones. Elements that it does not have are added. */
export function commandsFor(project: Project, elements: readonly Element[]): Command[] {
  return elements.flatMap((element) => {
    const before = find(project.elements, element.id)
    return before ? changes('elements', before, element) : [{ do: 'add', to: 'elements', entry: { ...element } } satisfies Command]
  })
}

export function sectionCommands(project: Project, line: SectionLine): Command[] {
  const before = find(project.sections, line.id)
  return before ? changes('sections', before, line) : [{ do: 'add', to: 'sections', entry: { ...line } }]
}

const changes = (collection: 'elements' | 'sections', before: { id: Id }, after: { id: Id }): Command[] =>
  Object.entries({ ...Object.fromEntries(Object.keys(before).map((field) => [field, null])), ...after }).flatMap(([field, to]): Command[] =>
    (isSame((before as Record<string, unknown>)[field], to) ? [] : [{ do: 'set', in: collection, id: after.id, field: [field], to }]))
