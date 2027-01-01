import { passingBy, type Passing } from '../core/storeys'
import type { Id, Project } from '../core/types'

const kept = new WeakMap<Project, Map<Id, Passing>>()

/** What counts on a storey without standing on it, such as the walls of a double height. */
export function passingOn(project: Project, storeyId: Id): Passing {
  const known = kept.get(project) ?? passingEverywhere(project)
  kept.set(project, known)
  return known.get(storeyId) ?? { through: [], beside: [], slopes: [] }
}

function passingEverywhere(project: Project): Map<Id, Passing> {
  const passing = passingBy(project, Object.values(project.elements))
  return new Map(Object.values(project.storeys).map((storey) => [storey.id, passing(storey)]))
}
