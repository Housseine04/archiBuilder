import type { Element, Id, Opening, Project } from '../core/types'
import { find, heightOf, resolve } from '../core/values'
import { warnings } from '../core/warnings'
import type { Polygon } from '../plan'
import type { Shape } from '../shapes/types'
import { isMissing } from './project'

/** A part that a drawing leaves out, with the reason when it is not a missing value. */
export interface LeftOut {
  id: Id
  reason?: string
}

/** The parts of the building that have no volume. An opening is shown where its wall is. */
export function withoutVolume(project: Project, shapes: ReadonlyMap<Id, Shape>, isShown: (holder: Element) => boolean): LeftOut[] {
  return [...shapes.values()].filter(({ incomplete, pieces }) => incomplete.length > 0 && pieces.length === 0).flatMap(({ id, incomplete }) => {
    const element = find(project.elements, id)
    const holder = element?.type === 'opening' ? find(project.elements, element.wall) : element
    return element && holder && isShown(holder) ? [leftOut(project, element, incomplete[0]!)] : []
  })
}

function leftOut(project: Project, element: Element, reason: string): LeftOut {
  const { id } = element
  const isPitched = element.type === 'roof' && Object.keys(element.slopes).length > 0
  return !isPitched && isMissing(project, element) ? { id } : { id, reason: warningAbout(project, id) ?? reason }
}

/** The warning of the core says more than the shape, such as by how much a window passes the top of its wall. */
export function warningAbout(project: Project, id: Id): string | undefined {
  const text = warnings(project).find(({ concerns }) => concerns[0] === id)?.text
  return text && `Non dessiné : ${text[0]!.toLowerCase()}${text.slice(1)}`
}

/**
 * Where an opening without volume would be, in a wall that has one: between its jambs, and up to the edges of the wall
 * where its own height is unknown or passes them.
 */
export interface Place {
  polygon: Polygon
  low: number
  high: number
}

export function placesOf(project: Project, shapes: ReadonlyMap<Id, Shape>, missing: readonly LeftOut[]): Map<Id, Place> {
  return new Map(missing.flatMap(({ id }) => {
    const [opening, polygon] = [find(project.elements, id), shapes.get(id)?.outline?.polygon]
    const place = opening?.type === 'opening' && polygon ? placeOf(project, opening, polygon) : null
    return place ? [[id, place]] : []
  }))
}

function placeOf(project: Project, opening: Opening, polygon: Polygon): Place | null {
  const wall = find(project.elements, opening.wall)
  if (wall?.type !== 'wall') return null
  const [base, top] = [heightOf(project, wall.base), heightOf(project, wall.top)]
  if (base === undefined || top === undefined || top <= base) return null
  const [sill, height] = [resolve(project, opening.sill), resolve(project, opening.height)]
  const low = sill === undefined ? base : Math.max(base, base + sill)
  const high = sill === undefined || height === undefined ? top : Math.min(top, base + sill + height)
  return high > low ? { polygon, low, high } : { polygon, low: base, high: top }
}
