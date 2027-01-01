import type { Project } from '../core/types'
import { heightOf, resolve } from '../core/values'
import { region } from '../draw/region'
import type { Polygon } from '../plan/polygon'
import { polygonOf } from '../plan/rooms'
import { platesOf, standingWalls } from '../shapes/storeys'
import { flatAt } from './plane'
import type { Cut } from './types'

const block = (polygon: Polygon, low: number, high: number, by: Cut['by']): Cut => ({ polygon, bottom: flatAt(low), high, by })

/**
 * The places where a building leaves no ground: its parts, and the air above its floors up to what covers them, or up to the sky.
 * A roof has no such air, so a cellar that goes on under the garden carries its earth. Only what begins below `highest` counts.
 */
export function buildingCuts(project: Project, highest: number): Cut[] {
  const plates = platesOf(project)
  const blocks = Object.values(project.elements).flatMap((element): Cut[] => {
    if (element.type !== 'pillar' && element.type !== 'lift' && element.type !== 'footing') return []
    const [polygon, high] = [polygonOf(element.outline), heightOf(project, element.top)]
    const depth = element.type === 'footing' ? resolve(project, element.depth) : undefined
    const low = element.type === 'footing' ? (high === undefined || depth === undefined ? undefined : high - depth) : heightOf(project, element.base)
    return polygon && low !== undefined && high !== undefined ? [block(polygon, low, high, 'building')] : []
  })
  const solid = [
    ...Object.keys(project.storeys).flatMap((storey) => standingWalls(project, storey)).map(({ polygon, low, high }) => block(polygon, low, high, 'building')),
    ...plates.map(({ polygon, low, high }) => block(polygon, low, high, 'building')),
    ...blocks,
  ]
  const air = plates.filter(({ isRoof, high }) => !isRoof && high < highest).flatMap(({ polygon, high }): Cut[] => {
    const covers = plates.filter(({ low }) => low >= high - 1e-6).sort((a, b) => a.low - b.low)
    const found: Cut[] = []
    let open = [polygon]
    for (const cover of covers) {
      const rest = region(open, [cover.polygon])
      found.push(...region(open, rest).map((part) => block(part, high, cover.low, 'air')))
      open = rest
      if (open.length === 0) break
    }
    return [...found, ...open.map((part) => block(part, high, Infinity, 'air'))]
  })
  return [...solid, ...air].filter(({ bottom: [, , low], high }) => low < highest && high > low)
}
