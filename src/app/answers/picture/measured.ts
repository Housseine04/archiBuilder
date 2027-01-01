import { axisOf, holderOf, pathsOf, placeOn, type Axis } from '../../../core/ends'
import { lengthOf as pathLength } from '../../../core/geometry'
import { flatten, pointAt } from '../../../core/path'
import { isUpright } from '../../../core/tie'
import type { Bound, Element, Field, Id, Point, Project, Question } from '../../../core/types'
import { find, resolve } from '../../../core/values'
import { dot } from '../../../core/vectors'
import { chainOf, lengthOf } from '../facts'

/** What a question measures in the building, from each place to the next. Level 0,00 has no entry in a project. */
export interface Measured {
  bounds: ReadonlyArray<Bound | 'zero'>
  along?: number
  isUpright: boolean
}

/** Undefined when what it asks is not a length between two places. */
export function measuredBy(project: Project, question: Question): Measured | undefined {
  const length = lengthOf(project, question)
  const run = length ?? chainOf(project, question)?.run
  if (run) return { bounds: run.bounds, isUpright: isUpright(run.bounds[0]!), ...(run.along !== undefined && { along: run.along }) }
  const [first] = question.concerns
  if (first?.in === 'levels') return { bounds: ['zero', { kind: 'level', level: first.id }], isUpright: true }
  const place = first?.in === 'globals' ? placeOfGlobal(project, question, first.id) : first?.in === 'elements' && first.field ? { id: first.id, field: first.field } : undefined
  const element = place && find(project.elements, place.id)
  const bounds = element && boundsOf(element, place.field)
  return bounds && { bounds, isUpright: isUpright(bounds[0]!) }
}

/** The first element that follows a common value, and the field where it does. */
export function placeOfGlobal(project: Project, { concerns }: Question, id: Id): { id: Id; field: Field } | undefined {
  for (const concern of concerns) {
    const element = concern.in === 'elements' ? find(project.elements, concern.id) : undefined
    const field = element && fieldThat(element, id)
    if (field) return { id: element.id, field }
  }
  return undefined
}

function fieldThat(data: object, global: Id): Field | undefined {
  for (const [key, inside] of Object.entries(data)) {
    if (typeof inside !== 'object' || inside === null) continue
    if ((inside as { global?: Id }).global === global) return [key]
    const deeper = fieldThat(inside as object, global)
    if (deeper) return [key, ...deeper]
  }
  return undefined
}

/** The two places between which a size of an element is measured. */
function boundsOf(element: Element, field: Field): [Bound, Bound] | undefined {
  const [name, last] = [String(field[0]), field.at(-1)]
  const offset = last === 'offset' ? (element as unknown as Record<string, { level: Id }>)[name] : undefined
  const from: Bound | undefined = offset && { kind: 'level', level: offset.level }
  const edge = (one: 'start' | 'end' | 'sill' | 'head'): Bound => ({ kind: 'opening', opening: element.id, edge: one })
  const end = (kind: 'top' | 'bottom'): Bound => ({ kind, element: element.id })
  if (element.type === 'opening') {
    if (from) return [from, edge(name === 'sillAt' ? 'sill' : 'head')]
    switch (field.length === 1 ? name : '') {
      case 'position': return [{ kind: 'wall', wall: element.wall, face: 'path', end: 'start' }, edge('start')]
      case 'width': return [edge('start'), edge('end')]
      case 'sill': return [end('bottom'), edge('sill')].map((bound) => (bound.kind === 'bottom' ? { kind: 'bottom', element: element.wall } : bound)) as [Bound, Bound]
      case 'height': return [edge('sill'), edge('head')]
      default: return undefined
    }
  }
  if (from && name !== 'upper') return [from, end(name === 'base' || name === 'from' ? 'bottom' : 'top')]
  const isWhole = (element.type === 'railing' && name === 'height') || (element.type === 'footing' && name === 'depth')
  return isWhole ? [end('bottom'), end('top')] : undefined
}

export const axisIn = (project: Project, { bounds, along, isUpright: isUp }: Measured): Axis | undefined =>
  (isUp ? 'up' : axisOf(project, bounds as Bound[], along))

/** How far each place is along the axis, or undefined while one of them is not known. */
export function placesIn(project: Project, { bounds }: Measured, axis: Axis): number[] | undefined {
  const at = bounds.map((bound) => (bound === 'zero' ? 0 : placeOn(project, bound, axis)))
  return at.every((place) => place !== undefined) ? at : undefined
}

/** From where to where a place goes across the axis, such as a wall from one end to the other. */
export function reachOf(project: Project, bound: Bound, across: Point): readonly [number, number] | undefined {
  if (bound.kind === 'level') return undefined
  const element = find(project.elements, holderOf(bound))
  if (!element) return undefined
  const points = bound.kind === 'point' ? [pathsOf(element).flatMap((path) => path.points)[bound.point]!]
    : bound.kind === 'wall' && bound.end && element.type === 'wall' ? [element.path.points.at(bound.end === 'start' ? 0 : -1)!]
      : pointsOf(project, element)
  const places = points.map((point) => dot(point, across))
  return [Math.min(...places), Math.max(...places)]
}

/** The middle of an opening, or the lines of anything else. */
function pointsOf(project: Project, element: Element): Point[] {
  if (element.type !== 'opening') return pathsOf(element).flatMap((path) => flatten(path, false))
  const middle = middleOf(project, element.id)
  return middle ? [middle.at] : []
}

/** The middle of something along its line, with the direction of the line. In a wall, a place without an opening when there is one. */
export function middleOf(project: Project, id: Id): { at: Point; direction: Point } | undefined {
  const element = find(project.elements, id)
  if (element?.type === 'opening') {
    const wall = find(project.elements, element.wall)
    const [position, width] = [resolve(project, element.position), resolve(project, element.width)]
    return wall?.type === 'wall' && position !== undefined ? pointAt(wall.path, position + (width ?? 0) / 2) : undefined
  }
  if (!element || !('path' in element)) return undefined
  const length = pathLength(element.path)
  const openings = Object.values(project.elements).flatMap((one) => (one.type === 'opening' && one.wall === id ? [one] : []))
  const isFull = (at: number) => openings.every((one) => {
    const [from, width] = [resolve(project, one.position), resolve(project, one.width)]
    return from === undefined || width === undefined || at < from || at > from + width
  })
  const part = [0.5, 0.35, 0.65, 0.2, 0.8, 0.08, 0.92].find((one) => isFull(one * length)) ?? 0.5
  return pointAt(element.path, part * length)
}

/** The lengths between the places, as they are built. */
export function builtFigures(project: Project, measured: Measured): number[] | undefined {
  const axis = axisIn(project, measured)
  const places = axis && placesIn(project, measured, axis)
  return places?.slice(1).map((place, i) => Math.abs(place - places[i]!))
}
