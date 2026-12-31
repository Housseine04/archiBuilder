import type { LayerRole } from '../core/types'
import { groupBy } from '../core/values'
import type { Polygon } from '../plan/polygon'
import { insulation } from './hatch'
import { line } from './paper'
import { partsOf, region, ringsOf } from './region'
import type { Ink, Mark, Spot } from './types'

/** Fills of what is cut. The structure stands out, the other layers stay light. */
export const FILL = { structure: '#5a5a5a', light: '#ffffff', finish: '#dcd9d3' }

/** A piece of what has been cut. */
export interface CutPart {
  polygon: Polygon
  role: LayerRole
  /** Parts with the same role and look are drawn as one. The structure is always drawn as one. */
  look: string
}

/** The fills and lines of cut material, on paper: bold around the structure, light between the layers. */
export function cutMarks(parts: readonly CutPart[], onPaper: (polygon: Polygon) => Polygon, without: readonly Polygon[] = []): Mark[] {
  const merged = [...groupBy(parts, ({ role, look }) => (role === 'structure' ? role : `${role} ${look}`)).values()].flatMap((group) =>
    region(group.map(({ polygon }) => polygon), without).map((polygon) => ({ role: group[0]!.role, polygon: onPaper(polygon) })))
  const hasStructure = merged.some(({ role }) => role === 'structure')
  // Seen as a whole, the cut has a clear edge even where a light finish covers the structure.
  const whole = region(parts.map(({ polygon }) => polygon), without).map(onPaper)
  return [
    ...merged.map(({ role, polygon }): Mark => ({
      kind: 'area', ink: 'cut-fill', rings: ringsOf(polygon) as Spot[][],
      colour: role === 'structure' ? FILL.structure : role === 'finish' ? FILL.finish : FILL.light,
    })),
    ...merged.flatMap(({ role, polygon }) => (role === 'insulation' ? insulation(polygon).map((points) => line('insulation', points)) : [])),
    ...merged.flatMap(({ role, polygon }) => outlines(role === 'structure' ? 'cut' : 'far-edge', [polygon])),
    ...outlines(hasStructure ? 'edge' : 'cut', whole),
  ]
}

export const outlines = (ink: Ink, polygons: readonly Polygon[]): Mark[] =>
  polygons.flatMap((polygon) => ringsOf(polygon).map((ring) => line(ink, ring, true)))

/** The edges of shapes, where nothing covers them. */
export function edgesOutside(ink: Ink, polygons: readonly Polygon[], covers: readonly Polygon[], onPaper: (points: Spot[]) => Spot[]): Mark[] {
  return polygons.flatMap(ringsOf).flatMap((ring) =>
    partsOf([...ring, ring[0]!], covers, 'outside').map((points) => line(ink, onPaper(points))))
}
