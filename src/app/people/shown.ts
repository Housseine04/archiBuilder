import { memo } from '../../core/memo'
import type { Id, Project } from '../../core/types'
import { find } from '../../core/values'
import { isPerson } from '../../library'
import type { Shape } from '../../shapes'

const isSomeone = (project: Project, id: Id): boolean => {
  const element = find(project.elements, id)
  return element?.type === 'item' && isPerson(element.model)
}

/** What the maquette receives. While the people are hidden their shapes are null, which takes them out of the picture. */
export const shapesShown = (project: Project, shapes: ReadonlyMap<Id, Shape | null>, arePeopleShown: boolean): ReadonlyMap<Id, Shape | null> =>
  arePeopleShown ? shapes : new Map([...shapes].map(([id, shape]) => [id, isSomeone(project, id) ? null : shape]))

const kept = memo<Project, Project>()

/** What the drawings are made from while the people are hidden: the same building with nobody in it. */
export const withoutPeople = (project: Project): Project => kept(project, [], () =>
  ({ ...project, elements: Object.fromEntries(Object.entries(project.elements).filter(([id]) => !isSomeone(project, id))) }))
