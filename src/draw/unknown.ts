import { lazy } from '../core/memo'
import type { Element, Id, Opening, Project } from '../core/types'
import { sizesOf } from '../core/opening'
import { find, heightOf, resolve } from '../core/values'
import { warnings } from '../core/warnings'
import { wallShape, type Polygon } from '../plan'
import type { Surface } from '../roofs'
import { ribbon } from '../shapes/ribbon'
import { endingIt, roofsOver, type RoofOver } from '../shapes/roofs'
import type { Shape } from '../shapes/types'
import { isMissing } from './project'

/** In metres: too thin to be taken for a width. */
const THIN = 0.002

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
  return isMissing(project, element) ? { id } : { id, reason: warningAbout(project, id) ?? reason }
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
  /** The undersides of the sloped roofs that end the wall: it goes no higher than they are. */
  roofs: readonly Surface[]
}

export function placesOf(project: Project, shapes: ReadonlyMap<Id, Shape>, missing: readonly LeftOut[]): Map<Id, Place> {
  const roofs = lazy(() => roofsOver(project))
  return new Map(missing.flatMap(({ id }) => {
    const opening = find(project.elements, id)
    const polygon = opening?.type === 'opening' && (shapes.get(id)?.outline?.polygon ?? startOf(project, opening))
    const place = opening?.type === 'opening' && polygon ? placeOf(project, opening, polygon, roofs) : null
    return place ? [[id, place]] : []
  }))
}

/** Without its width, an opening is only known by the jamb, or the middle, from which it is measured. */
function startOf(project: Project, { wall: id, position, width, anchor }: Opening): Polygon | null {
  const [wall, at] = [find(project.elements, id), resolve(project, position)]
  const shape = wall?.type === 'wall' ? wallShape(project, id) : null
  if (wall?.type !== 'wall' || !shape?.ok || at === undefined || resolve(project, width) !== undefined) return null
  const [from, to] = anchor === 'end' ? [at - THIN, at] : [at, at + THIN]
  return ribbon(wall.path, from, to, shape.offsets[0]!, shape.offsets.at(-1)!)
}

function placeOf(project: Project, opening: Opening, polygon: Polygon, roofs: () => RoofOver[]): Place | null {
  const wall = find(project.elements, opening.wall)
  if (wall?.type !== 'wall') return null
  const [base, top] = [heightOf(project, wall.base), heightOf(project, wall.top)]
  if (base === undefined || top === undefined || top <= base) return null
  const { sill, height } = sizesOf(project, opening)
  const low = sill === undefined ? base : Math.max(base, base + sill)
  const high = sill === undefined || height === undefined ? top : Math.min(top, base + sill + height)
  const under = endingIt(roofs(), polygon, top).map(({ ceiling }) => ceiling)
  return high > low ? { polygon, low, high, roofs: under } : { polygon, low: base, high: top, roofs: under }
}
