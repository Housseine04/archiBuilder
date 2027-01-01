import type { Wall } from '../core/types'
import { find } from '../core/values'
import { flatten, storeyPlan, type Polygon, type WallShape } from '../plan'
import { polygonOf } from '../plan/rooms'
import { cutMarks, cutShape, edgesOutside, outlines, type CutPart, type CutShape } from './cut-marks'
import { PLAIN } from './look'
import { line } from './paper'
import type { Cut, PlanStorey } from './plan-storey'
import { isProposed } from './project'
import { region } from './region'
import type { Mark } from './types'

export interface PlanWall {
  wall: Wall
  shape: Extract<WallShape, { ok: true }>
  at: Cut
  /** Height of the base above the floor of the storey, when it is known. */
  base: number | undefined
}

/** The walls and pillars of a storey. */
export interface PlanStructure {
  walls: PlanWall[]
  /** Walls whose thickness is unknown: only their line can be drawn. */
  thin: Wall[]
  pillars: { polygon: Polygon; at: Cut }[]
  /** What is cut, and what stands lower than the cut. */
  solid: Polygon[]
  low: Polygon[]
}

export function structureOf({ project, storey, of, above, compare }: PlanStorey): PlanStructure {
  const [walls, thin]: [PlanWall[], Wall[]] = [[], []]
  for (const [id, shape] of storeyPlan(project, storey.id).walls) {
    const wall = find(project.elements, id)
    if (wall?.type !== 'wall') continue
    if (shape.ok) walls.push({ wall, shape, base: above(wall.base), at: compare(wall.base, wall.top) })
    else thin.push(wall)
  }
  const pillars = of('pillar').flatMap((pillar) => {
    const polygon = polygonOf(pillar.outline)
    return polygon ? [{ polygon, at: compare(pillar.base, pillar.top) }] : []
  })
  const all = [...walls.map(({ at, shape: { outline } }) => ({ at, polygon: outline })), ...pillars]
  const those = (wanted: Cut) => all.filter(({ at }) => at === wanted).map(({ polygon }) => polygon)
  return { walls, thin, pillars, solid: region(those('cut')), low: region(those('below')) }
}

/** What the plane cuts of the walls and pillars. `passages` are the openings that it goes through. */
export function structureCut({ shape }: PlanStorey, { walls, pillars }: PlanStructure, passages: readonly Polygon[]): CutShape {
  const parts: CutPart[] = [
    ...walls.filter(({ at }) => at === 'cut').flatMap(({ shape: { layers } }) =>
      layers.map(({ layer, polygon }): CutPart => ({ polygon, role: layer.role, look: `${layer.name} ${layer.material ?? ''}` }))),
    ...pillars.filter(({ at }) => at === 'cut').map(({ polygon }): CutPart => ({ polygon, role: 'structure', look: '' })),
  ]
  return cutShape(parts, shape, passages)
}

/** The walls and pillars that the plane does not cut, and those that wait for a value. */
export function uncutMarks({ project, onPaper, shape }: PlanStorey, { walls, thin, pillars, solid, low }: PlanStructure): Mark[] {
  const waiting = [
    ...walls.filter(({ at, wall }) => at === 'unknown' || isProposed(project, wall)).map(({ shape: { outline } }) => outline),
    ...pillars.filter(({ at }) => at === 'unknown').map(({ polygon }) => polygon),
  ]
  return [
    ...edgesOutside('edge', low, solid, onPaper),
    ...edgesOutside('above', walls.filter(({ at }) => at === 'above').map(({ shape: { outline } }) => outline), solid, onPaper),
    ...outlines('incomplete', waiting.map(shape)),
    ...thin.map(({ path }) => line('incomplete', onPaper(flatten(path, false)))),
  ]
}

/** Walls and pillars, with the openings that the plane goes through. */
export const structureMarks = (plan: PlanStorey, structure: PlanStructure, passages: readonly Polygon[]): Mark[] =>
  [...cutMarks(structureCut(plan, structure, passages), PLAIN.cut), ...uncutMarks(plan, structure)]
