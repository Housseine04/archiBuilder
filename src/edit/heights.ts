import type { Element, ElementType, Height, Id, Project } from '../core/types'
import { levelAbove } from '../core/storeys'
import { heightOf } from '../core/values'
import type { Scene } from './scene'

type Of<T extends ElementType> = Extract<Element, { type: T }>

/** A height that the architect has not given: it becomes a question. */
export const unknownFrom = (level: Id): Height => ({ level, offset: { status: 'unknown' } })

export const floorOf = ({ project, storey }: Scene): Height => ({ level: project.storeys[storey]!.level })

/** Under the next storey, or somewhere above this one: how far is a question. */
export function ceilingOf(scene: Scene): Height {
  const { project, storey } = scene
  return unknownFrom(levelAbove(project, project.storeys[storey]!)?.id ?? floorOf(scene).level)
}

/** The last element of a kind on this storey: what the architect gave for it is offered again. */
export function lastOf<T extends ElementType>({ project, storey }: Scene, type: T): Of<T> | undefined {
  return Object.values(project.elements).findLast((element): element is Of<T> => element.type === type && element.storey === storey)
}

/** Whether one thing is known to start above the end of another one, so that they never meet. */
export function areApart(project: Project, a: { base: Height; top: Height }, b: { base: Height; top: Height }): boolean {
  const isAbove = (base: Height, top: Height) => {
    const [low, high] = [heightOf(project, base), heightOf(project, top)]
    return low !== undefined && high !== undefined && low >= high
  }
  return isAbove(a.base, b.top) || isAbove(b.base, a.top)
}
