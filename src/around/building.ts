import type { Point, Project } from '../core/types'
import { flatten, storeyPlan } from '../plan'
import { union } from '../plan/arrangement'
import { area, boxesMeet, boxOf, contains, type Polygon } from '../plan/polygon'
import { toProject } from './frame'
import { isHidden } from './heights'
import type { Extract, Surroundings } from './types'

/** What the building covers on the ground: the walls and floors of its storey 0, without its inner gaps. In project axes. */
export function footprintOf(project: Project): Polygon[] {
  const ground = Object.values(project.storeys).find(({ order }) => order === 0)
  if (!ground) return []
  const walls = [...storeyPlan(project, ground.id).walls.values()].flatMap((wall) => (wall.ok ? [wall.outline] : []))
  const floors = Object.values(project.elements).flatMap((element): Polygon[] =>
    (element.type === 'slab' && element.storey === ground.id ? [{ outer: flatten(element.outline, true), holes: [] }] : []))
  return union([...walls, ...floors]).map(({ outer }) => ({ outer, holes: [] }))
}

/** The middle of what the building covers: what is turned turns around it. */
export function middleOf(footprint: readonly Polygon[]): Point {
  if (footprint.length === 0) return [0, 0]
  const { minX, minY, maxX, maxY } = boxOf(footprint.flatMap(({ outer }) => outer))
  return [(minX + maxX) / 2, (minY + maxY) / 2]
}

/** Smaller overlaps come from the precision of the maps, or from a shared wall. */
const LEAST = { area: 2, share: 0.05 }

/** A neighbour or a tree that stands where the building goes, with the share of it that the building covers. */
export interface Beneath {
  id: string
  kind: 'neighbour' | 'tree'
  share: number
}

/** What the architect probably wants to hide first, the most covered before the others. Nothing is hidden by itself. */
export function beneath({ neighbours, trees }: Pick<Extract, 'neighbours' | 'trees'>, around: Surroundings, north: number, footprint: readonly Polygon[]): Beneath[] {
  if (footprint.length === 0) return []
  const place = toProject(around.at, north)
  const box = boxOf(footprint.flatMap(({ outer }) => outer))
  const size = total(footprint)
  const standing = neighbours.flatMap((one): Beneath[] => {
    if (isHidden(around, one.id)) return []
    const covered = one.footprint.map(({ outer, holes }): Polygon => ({ outer: outer.map(place), holes: holes.map((hole) => hole.map(place)) }))
    if (covered.length === 0 || !boxesMeet(box, boxOf(covered.flatMap(({ outer }) => outer)))) return []
    const own = total(union(covered))
    const common = own + size - total(union([...covered, ...footprint]))
    return common > LEAST.area && common / own > LEAST.share ? [{ id: one.id, kind: 'neighbour', share: Math.min(1, common / own) }] : []
  })
  const growing = trees.flatMap(({ id, at }): Beneath[] =>
    (!isHidden(around, id) && footprint.some((one) => contains(one, place(at))) ? [{ id, kind: 'tree', share: 1 }] : []))
  return [...standing.sort((a, b) => b.share - a.share), ...growing]
}

const total = (polygons: readonly Polygon[]) => polygons.reduce((sum, one) => sum + area(one), 0)
