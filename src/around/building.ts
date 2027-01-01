import { zeroOf } from '../core/ground'
import type { Point, Project, Storey } from '../core/types'
import { heightOf, known } from '../core/values'
import { flatten, storeyPlan } from '../plan'
import { union } from '../plan/arrangement'
import { passingOn } from '../plan/passing'
import { boxOf, contains, type Box, type Polygon } from '../plan/polygon'
import { changed, isOwn, type Things } from './changes'
import { toProject } from './frame'
import { isHidden } from './heights'
import { overlap } from './overlap'
import type { LandShape, ModelOrder, Surroundings } from './types'

/** What the building covers on the ground: the walls and floors of its storey 0 and of the other parts of a split level, without its inner gaps. In project axes. */
export function footprintOf(project: Project): Polygon[] {
  const ground = Object.values(project.storeys).find(({ order }) => order === 0)
  if (!ground) return []
  const storeys = new Set([ground.id, ...passingOn(project, ground.id).beside.map(({ storey }) => storey)])
  // The walls that come from another storey and pass through this one are among them.
  const walls = [...storeys].flatMap((storey) => [...storeyPlan(project, storey).walls.values()]).flatMap((wall) => (wall.ok ? [wall.outline] : []))
  const floors = Object.values(project.elements).flatMap((element): Polygon[] =>
    (element.type === 'slab' && storeys.has(element.storey) ? [{ outer: flatten(element.outline, true), holes: [] }] : []))
  return union([...walls, ...floors]).map(({ outer }) => ({ outer, holes: [] }))
}

/**
 * What the model of the surroundings is made from. `land` is what `createLandscaper` of src/ground gave for the same project: where the
 * architect drew the ground, hers counts. Null while there are no surroundings, or no north to turn them.
 */
export function orderOf(project: Project, land: LandShape | null): ModelOrder | null {
  const { around, ground, north: turned } = project.settings
  const north = known(turned)
  if (!around || north === undefined) return null
  const isBelow = ({ order, level }: Storey) => order < 0 || (heightOf(project, { level }) ?? 0) < 0
  return {
    // Level 0,00 has one height above the sea, wherever it was given.
    around: { ...around, zero: zeroOf(project.settings) }, north, footprint: footprintOf(project), hasBasement: Object.values(project.storeys).some(isBelow),
    ...(ground && land && { land: { outline: land.outline, surface: land.surface, level: land.level, foot: land.foot } }),
  }
}

/** The middle of what the building covers: what is turned turns around it. */
export function middleOf(footprint: readonly Polygon[]): Point {
  if (footprint.length === 0) return [0, 0]
  const { minX, minY, maxX, maxY } = boxOf(footprint.flatMap(({ outer }) => outer))
  return [(minX + maxX) / 2, (minY + maxY) / 2]
}

/** Smaller overlaps come from the precision of the maps, or from a shared wall: in square metres, as a share of the neighbour, and in depth, whatever its size. */
const LEAST = { area: 2, share: 0.05, depth: 0.6 }
/** Between the places that are looked at to know the depth, in metres. */
const STEP = 0.2

/** A neighbour or a tree that stands where the building goes, with the share of it that the building covers. */
export interface Beneath {
  id: string
  kind: 'neighbour' | 'tree'
  share: number
}

/** What the architect probably wants to hide first, the most covered before the others. Nothing is hidden by itself. */
export function beneath(maps: Things, around: Surroundings, north: number, footprint: readonly Polygon[]): Beneath[] {
  if (footprint.length === 0) return []
  const place = toProject(around.at, north)
  // Where the architect put them. What the architect drew is not a mistake of the maps: it is never proposed.
  const { neighbours, trees } = changed(maps, around)
  const isLeft = (id: string) => isHidden(around, id) || isOwn(around, id)
  const standing = neighbours.flatMap((one): Beneath[] => {
    const share = isLeft(one.id) ? null : coveredShare(one.footprint, place, footprint)
    return share === null ? [] : [{ id: one.id, kind: 'neighbour', share }]
  })
  const growing = trees.flatMap(({ id, at }): Beneath[] =>
    (!isLeft(id) && footprint.some((one) => contains(one, place(at))) ? [{ id, kind: 'tree', share: 1 }] : []))
  return [...standing.sort((a, b) => b.share - a.share), ...growing]
}

/** The share of an outline that the building covers, or null when that is no more than the precision of the maps or a shared wall. */
function coveredShare(outline: readonly Polygon[], place: (at: Point) => Point, footprint: readonly Polygon[]): number | null {
  const covered = outline.map(({ outer, holes }): Polygon => ({ outer: outer.map(place), holes: holes.map((hole) => hole.map(place)) }))
  const { area, share } = overlap(covered, footprint)
  return area > LEAST.area && (share > LEAST.share || isDeep(covered, footprint)) ? share : null
}

/** Whether a building that the architect added stands where the building of the project goes. Nothing asks to hide it: the architect is only told. */
export const isOnBuilding = (maps: Things, around: Surroundings, north: number, footprint: readonly Polygon[], id: string): boolean =>
  isOwn(around, id) && changed(maps, around).neighbours.some((one) => one.id === id && coveredShare(one.footprint, toProject(around.at, north), footprint) !== null)

/** Whether two outlines go into each other further than the thickness of a wall: a circle that is as wide as that has its place in both. */
function isDeep(a: readonly Polygon[], b: readonly Polygon[]): boolean {
  const [one, other] = [a, b].map((polygons) => boxOf(polygons.flatMap(({ outer }) => outer))) as [Box, Box]
  const [minX, minY, maxX, maxY] = [Math.max(one.minX, other.minX), Math.max(one.minY, other.minY), Math.min(one.maxX, other.maxX), Math.min(one.maxY, other.maxY)]
  const isIn = (polygons: readonly Polygon[], at: Point) => polygons.some((polygon) => contains(polygon, at, -LEAST.depth / 2))
  for (let x = minX + STEP / 2; x < maxX; x += STEP) {
    for (let y = minY + STEP / 2; y < maxY; y += STEP) if (isIn(b, [x, y]) && isIn(a, [x, y])) return true
  }
  return false
}
