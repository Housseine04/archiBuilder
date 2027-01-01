import { metres } from '../core/french'
import type { Point, Project, Roof } from '../core/types'
import { heightOf, resolve } from '../core/values'
import { region } from '../draw/region'
import { where } from '../plan/arrangement'
import { area, contains, type Polygon } from '../plan/polygon'
import { heightOn, roofOf, type Surface } from '../roofs'
import { isSloped } from '../shapes/roofs'
import { platesOf } from '../shapes/storeys'
import { footprintsOf } from './envelope'
import type { Volume } from './eye'
import { prism } from './prism'
import type { Subject } from './subject'

/** Less than this is not a gesture, in square metres. */
const LEAST = 1
/** Heights that are closer are one height, and a storey that comes out of the ground by less is not a part of the volume. In metres. */
const SAME = 0.5
const OUT = 1

/** A part that one movement takes away from the volume. */
export interface Cut {
  polygon: Polygon
  low: number
  high: number
}

/** One movement of the volume, in the order in which they are drawn. */
export interface Step {
  id: 'block' | 'back' | 'hollow' | 'roof'
  name: string
  /** The shape in which everything happens, on the plan. */
  whole: readonly Polygon[]
  solids: Volume[]
  cuts: Cut[]
  /** What the movement changes, calculated. */
  says: string
  /** Where the volume stands. */
  foot: number
}

/** What a storey fills, up to the slopes of its roof. */
interface Part {
  name: string
  polygons: Polygon[]
  low: number
  high: number
}

/** « au R+2 », but « au niveau Combles ». */
const called = (storey: string) => (/\p{Ll}/u.test(storey) ? `niveau ${storey}` : storey)

/** What stands on the ground, what is set back, what is hollowed out, and the slopes of the roof. None while a height is unknown. */
export function stepsOf(subject: Subject): { steps: Step[]; foot: number } {
  const { project, land, top } = subject
  const { storeys, whole } = footprintsOf(subject)
  const ground = land.terrain && whole.length > 0 ? Math.min(...whole.flatMap(({ outer }) => outer).map(land.heightAt)) : 0
  const roofs = slopesOf(project)
  const standing = storeys.flatMap(({ floor: { storey, level, ceiling }, polygons }): Part[] => {
    const eaves = roofs.filter((roof) => roof.storey === storey.id).map(({ eaves }) => eaves)
    const high = Math.min(...eaves, ceiling ?? Infinity)
    return ceiling !== null && high > ground + OUT ? [{ name: storey.name, polygons, low: Math.max(level, ground), high }] : []
  })
  const foot = Math.min(...standing.map(({ low }) => low))
  if (top === null || standing.length === 0) return { steps: [], foot: ground }

  const plates = platesOf(project)
  const sizeOf = (polygons: readonly Polygon[]) => polygons.reduce((total, polygon) => total + area(polygon), 0)
  const heights = standing.flatMap(({ low, high }) => [low, high]).sort((a, b) => a - b).reduce<number[]>((kept, height) => (height - (kept.at(-1) ?? -Infinity) < SAME ? kept : [...kept, height]), [])
  const slices = heights.slice(1).map((high, i): Omit<Cut, 'polygon'> => ({ low: heights[i]!, high }))
  const isIn = ({ low, high }: Part, at: number) => low < at && high > at
  const middle = ({ low, high }: Omit<Cut, 'polygon'>) => (low + high) / 2

  // What the whole lacks at a height: open to the sky it is a set-back, and under something it is a hollow.
  const backs: Cut[] = []
  const hollows: Cut[] = []
  for (const slice of slices) {
    const { low, high } = slice
    const above = [
      ...standing.filter((part) => part.high > high + SAME).flatMap(({ polygons }) => polygons),
      ...plates.filter((plate) => plate.low > low + 1).map(({ polygon }) => polygon),
    ]
    for (const polygon of region(whole, standing.filter((part) => isIn(part, middle(slice))).flatMap(({ polygons }) => polygons))) {
      if (area(polygon) < LEAST) continue
      const open = above.length === 0 ? [polygon] : region([polygon], above)
      const covered = region([polygon], open)
      backs.push(...open.filter((one) => area(one) >= LEAST).map((one) => ({ polygon: one, low, high })))
      hollows.push(...covered.filter((one) => area(one) >= LEAST).map((one) => ({ polygon: one, low, high: lidOver(plates, one, low, high) })))
    }
  }
  const placeOf = ({ low }: Cut) => {
    const [at, under] = [standing.find((part) => Math.abs(part.low - low) < SAME), standing.find((part) => Math.abs(part.high - low) < SAME)]
    return at ? `au ${called(at.name)}` : under ? `au-dessus du ${called(under.name)}` : `au-dessus de ${metres(low)}`
  }
  const says = (cuts: Cut[]) => [...new Set(cuts.map(placeOf))].map((place) => `${Math.round(sizeOf(cuts.filter((cut) => placeOf(cut) === place).map(({ polygon }) => polygon)))} m² ${place}`).join(', ')
  const without = (...cuts: Cut[]) => slices.flatMap((slice) => prismsOf(slice, whole, cuts))

  const high = heights.at(-1)!
  const shared = { whole, foot }
  const slopes = roofs.flatMap(({ surface, eaves, id }) => surface.flatMap((plane, i) => {
    const isBoth = (at: Point) => contains(plane.polygon, at) && whole.some((one) => contains(one, at))
    return where([plane.polygon, ...whole], isBoth).map((polygon, k) => prism(polygon, Math.min(eaves, high), (at) => heightOn(plane, at), `${id}-${i}-${k}`))
  }))
  return {
    foot, steps: [
      {
        ...shared, id: 'block', name: "L'emprise", cuts: [], solids: whole.map((polygon, i) => prism(polygon, foot, high, `block-${i}`)),
        says: `${Math.round(sizeOf(whole))} m² × ${metres(Math.round((high - foot) * 100) / 100)}`,
      },
      ...(backs.length > 0 ? [{ ...shared, id: 'back' as const, name: 'Le retrait', solids: without(...backs), cuts: backs, says: `Retiré : ${says(backs)}` }] : []),
      ...(hollows.length > 0 ? [{ ...shared, id: 'hollow' as const, name: 'Le creux', solids: without(...backs, ...hollows), cuts: hollows, says: `Creusé : ${says(hollows)}` }] : []),
      ...(slopes.length > 0 ? [{ ...shared, id: 'roof' as const, name: 'Le toit', solids: [...without(...backs, ...hollows), ...slopes], cuts: [], says: roofSays(roofs, top) }] : []),
    ],
  }
}

interface Slopes {
  id: string
  storey: string
  surface: Surface
  /** Where the slopes begin, above the outline. */
  eaves: number
  angles: number[]
}

const slopesOf = (project: Project): Slopes[] => Object.values(project.elements).filter((element): element is Roof => element.type === 'roof' && isSloped(element)).flatMap((roof) => {
  const [built, eaves] = [roofOf(project, roof), heightOf(project, roof.top)]
  return built.ok && eaves !== undefined
    ? [{ id: roof.id, storey: roof.storey, surface: built.made.surfaces[0]!, eaves, angles: Object.values(roof.slopes).flatMap((slope) => resolve(project, slope) ?? []) }] : []
})

function roofSays(roofs: readonly Slopes[], top: number): string {
  const angles = [...new Set(roofs.flatMap((roof) => roof.angles))].sort((a, b) => a - b).map((angle) => String(angle).replace('.', ','))
  const last = angles.pop()
  return `${angles.length > 0 ? `Pentes de ${angles.join(', ')} et` : 'Pente de'} ${last}°, sommet à ${metres(top)}`
}

/** A hollow stops under the slab that covers it. */
function lidOver(plates: ReturnType<typeof platesOf>, { outer }: Polygon, low: number, high: number): number {
  const middle = middleOf(outer)
  return Math.min(high, ...plates.filter((plate) => plate.low > low + 1 && contains(plate.polygon, middle)).map((plate) => plate.low))
}

/** One slice of the whole volume, without what the movements took away from it. */
function prismsOf({ low, high }: Omit<Cut, 'polygon'>, whole: readonly Polygon[], cuts: readonly Cut[]): Volume[] {
  const own = cuts.filter((cut) => cut.low === low)
  const lids = own.filter((cut) => cut.high < high - 0.01).map((cut, i) => prism(cut.polygon, cut.high, high, `${low}-lid-${i}`))
  const rest = own.length > 0 ? region(whole, own.map(({ polygon }) => polygon)) : whole
  return [...rest.map((polygon, i) => prism(polygon, low, high, `${low}-${i}`)), ...lids]
}

export const middleOf = (ring: readonly Point[]): Point => [ring.reduce((sum, [x]) => sum + x, 0) / ring.length, ring.reduce((sum, [, y]) => sum + y, 0) / ring.length]
