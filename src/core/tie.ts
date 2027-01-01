import { anything, choice, identifier, number, object, seen, variant } from './check'
import type { Check } from './check'
import { elementName, quoted } from './french'
import type { Bound, Element, Project, Tie } from './types'
import { find } from './values'

/** Its names are not references: a figure that was read stays when what it measures is removed. */
const bound = variant('kind', {
  level: object({ kind: anything, level: identifier }),
  wall: object({ kind: anything, wall: identifier, face: choice('left', 'right', 'path') }, { end: choice('start', 'end') }),
  opening: object({ kind: anything, opening: identifier, edge: choice('start', 'end', 'sill', 'head') }),
  point: object({ kind: anything, element: identifier, point: number((v) => Number.isInteger(v) && v >= 0, "ce point n'existe pas") }),
  top: object({ kind: anything, element: identifier }),
  bottom: object({ kind: anything, element: identifier }),
  ridge: object({ kind: anything, element: identifier }),
})

/** What a written length runs between. */
export const tie: Check = (data, at, found) => {
  const problem = object({ from: bound, to: bound }, { along: number(), seen })(data, at, found)
  if (problem) return problem
  const { from, to } = data as Tie
  return JSON.stringify(from) === JSON.stringify(to) ? 'une cote a deux bouts différents' : undefined
}

/** Why a length cannot run between two places of the project, in French. */
export const tieProblem = (project: Project, { from, to }: Tie): string | undefined =>
  boundProblem(project, from) ?? boundProblem(project, to)
  ?? (isUpright(from) === isUpright(to) ? undefined : "Une cote ne peut pas aller d'une hauteur à un endroit du plan.")

/** Whether a place is a height, and not somewhere in plan. */
export const isUpright = (bound: Bound) => (bound.kind === 'opening' ? bound.edge === 'sill' || bound.edge === 'head' : bound.kind !== 'wall' && bound.kind !== 'point')

function boundProblem(project: Project, bound: Bound): string | undefined {
  if (bound.kind === 'level') return find(project.levels, bound.level) ? undefined : `Le niveau ${quoted(bound.level)} n'existe pas.`
  const id = bound.kind === 'wall' ? bound.wall : bound.kind === 'opening' ? bound.opening : bound.element
  const element = find(project.elements, id)
  if (!element) return `L'élément ${quoted(id)} n'existe pas.`
  return hasPlace(element, bound) ? undefined : `Une cote ne peut pas se mesurer là sur ${elementName(project, element)}.`
}

function hasPlace(element: Element, bound: Exclude<Bound, { kind: 'level' }>): boolean {
  switch (bound.kind) {
    case 'wall': case 'opening': return element.type === bound.kind
    case 'point': return bound.point < pointsOf(element)
    case 'top': case 'bottom': return !['room', 'limit', 'item'].includes(element.type)
    case 'ridge': return element.type === 'roof'
  }
}

function pointsOf(element: Element): number {
  const paths = 'path' in element ? [element.path] : 'outline' in element ? [element.outline, ...('holes' in element ? element.holes ?? [] : [])] : []
  return paths.reduce((sum, { points }) => sum + points.length, 0)
}
