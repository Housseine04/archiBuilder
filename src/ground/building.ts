import type { Element, Id, Point, Project, Roof, Slab } from '../core/types'
import { heightOf, resolve } from '../core/values'
import { region, ringsOf } from '../draw/region'
import { assemblyThickness } from '../plan'
import { area, boxesMeet, boxOf, type Polygon } from '../plan/polygon'
import { polygonOf } from '../plan/rooms'
import { platesOf, standingWalls, type Plate, type Standing } from '../shapes/storeys'
import { NARROW } from './constants'
import { flatAt } from './plane'
import type { Cut } from './types'

const block = (polygon: Polygon, low: number, high: number, by: Cut['by']): Cut => ({ polygon, bottom: flatAt(low), high, by })

/**
 * The places where a building leaves no ground: its parts, and the air above its floors up to what covers them, or up to the sky.
 * A roof has no such air, so a cellar that goes on under the garden carries its earth. Only what begins below `highest` counts.
 */
export function buildingCuts(project: Project, highest: number): { cuts: Cut[]; incomplete: Id[] } {
  const plates = platesOf(project)
  const walls = Object.keys(project.storeys).flatMap((storey) => standingWalls(project, storey))
  const blocks = Object.values(project.elements).flatMap((element): Cut[] => {
    if (element.type !== 'pillar' && element.type !== 'lift' && element.type !== 'footing') return []
    const [polygon, high] = [polygonOf(element.outline, element.type === 'footing' ? element.holes : []), heightOf(project, element.top)]
    const depth = element.type === 'footing' ? resolve(project, element.depth) : undefined
    const low = element.type === 'footing' ? (high === undefined || depth === undefined ? undefined : high - depth) : heightOf(project, element.base)
    return polygon && low !== undefined && high !== undefined ? [block(polygon, low, high, 'building')] : []
  })
  const solid = [
    ...walls.map(({ polygon, low, high }) => block(polygon, low, high, 'building')),
    ...plates.map(({ polygon, low, high }) => block(polygon, low, high, 'building')),
    ...blocks,
  ]
  const air = plates.filter(({ isRoof, high }) => !isRoof && high < highest).flatMap((plate): Cut[] => {
    const { high } = plate
    const covers = plates.filter(({ low }) => low >= high - 1e-6).sort((a, b) => a.low - b.low)
    const found: Cut[] = []
    const gaps = gapsAround(plate, walls)
    let open = gaps.length > 0 ? region([plate.polygon, ...gaps]) : [plate.polygon]
    for (const cover of covers) {
      const rest = region(open, [cover.polygon])
      found.push(...region(open, rest).map((part) => block(part, high, cover.low, 'air')))
      open = rest
      if (open.length === 0) break
    }
    return [...found, ...open.map((part) => block(part, high, Infinity, 'air'))]
  })
  return { cuts: [...solid, ...air].filter(({ bottom: [, , low], high }) => low < highest && high > low), incomplete: incompleteIn(project, highest) }
}

/** What is missing between a floor and the walls that close around it: no earth stands there, up the face of the wall. */
function gapsAround({ polygon, box, high }: Plate, walls: readonly Standing[]): Polygon[] {
  const around = walls.filter((wall) => wall.low <= high && wall.high > high && boxesMeet(box, wall.box, NARROW)).map((wall) => wall.polygon)
  const closed = region(around).flatMap(({ holes }) => holes.map((hole) => ({ outer: hole.toReversed(), holes: [] })))
  return region(closed, [polygon, ...around]).filter((gap) => 2 * area(gap) < NARROW * ringsOf(gap).reduce((sum, ring) => sum + lengthOf(ring), 0))
}

const lengthOf = (ring: readonly Point[]) => ring.reduce((sum, [x, y], i) => sum + Math.hypot(x - ring.at(i - 1)![0], y - ring.at(i - 1)![1]), 0)

/** The parts of a building that may stand in the ground and miss a value that says how much of it they take. */
function incompleteIn(project: Project, highest: number): Id[] {
  const elements = Object.values(project.elements)
  const floors = elements.filter((element): element is Slab | Roof => element.type === 'slab' || (element.type === 'roof' && Object.keys(element.slopes).length === 0))
    .map((element) => ({ id: element.id, top: heightOf(project, element.top), box: boxOf(element.outline.points) }))
  const isMissing = (element: Element): boolean => {
    switch (element.type) {
      case 'wall': case 'pillar': case 'lift': {
        const low = heightOf(project, element.base)
        if (low !== undefined && low >= highest) return false
        return low === undefined || heightOf(project, element.top) === undefined || (element.type === 'wall' && assemblyThickness(project, element.assembly) === undefined)
      }
      case 'footing': return heightOf(project, element.top) === undefined || resolve(project, element.depth) === undefined || element.extent === 'unknown'
      case 'slab': case 'roof': {
        const own = floors.find(({ id }) => id === element.id)
        if (!own || (own.top !== undefined && assemblyThickness(project, element.assembly) !== undefined)) return false
        // However thick it is, a floor above the land does not go through the one below it.
        return own.top === undefined || own.top < highest || !floors.some(({ top, box }) => top !== undefined && top < own.top! && boxesMeet(box, own.box))
      }
      default: return false
    }
  }
  return elements.filter(isMissing).map(({ id }) => id)
}
