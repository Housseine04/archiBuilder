import type { LayerRole } from '../core/types'
import { groupBy } from '../core/values'
import { isSame, type Polygon } from '../plan/polygon'
import { insulation } from './hatch'
import type { Look } from './look'
import { line, type Line } from './paper'
import { partsOf, region, ringsOf } from './region'
import type { Ink, Mark, Spot } from './types'

/** Fills of what is cut. The structure stands out, the other layers stay light. */
export const FILL = { structure: '#5a5a5a', whole: '#111111', light: '#ffffff', finish: '#dcd9d3' }

/** What is there, when it is not known what it is or how high it goes. */
export const WAITING = '#fbe6d8'

/** Two edges along one curve are drawn with other steps. In metres, they are never further apart than this. */
export const ONE_CURVE = 1e-3

/** A piece of what has been cut. */
export interface CutPart {
  polygon: Polygon
  role: LayerRole
  /** Parts with the same role and look are drawn as one. The structure is always drawn as one. */
  look: string
}

/** Cut material on paper, whatever its look: the parts that are drawn as one, and the outline of the whole. */
export interface CutShape {
  parts: { role: LayerRole; polygon: Polygon; zigzag: Spot[][] }[]
  whole: Polygon[]
}

interface Cutting {
  /** What is taken away. */
  without?: readonly Polygon[]
  /** In a section the floors enter the walls: their lighter layers stop at the structure. In a plan each wall already ends where it must. */
  isSection?: boolean
}

export function cutShape(parts: readonly CutPart[], onPaper: (polygon: Polygon) => Polygon, { without = [], isSection = false }: Cutting = {}): CutShape {
  const structure = isSection ? parts.flatMap(({ role, polygon }) => (role === 'structure' ? [polygon] : [])) : []
  return {
    parts: [...groupBy(parts, ({ role, look }) => (role === 'structure' ? role : `${role} ${look}`)).values()].flatMap((group) =>
      region(group.map(({ polygon }) => polygon), isLight(group[0]!) ? [...without, ...structure] : without).map((cut) => {
        const [{ role }, polygon] = [group[0]!, onPaper(cut)]
        return { role, polygon, zigzag: role === 'insulation' ? signIn(cut, polygon) : [] }
      })),
    whole: region(parts.map(({ polygon }) => polygon), without).map(onPaper),
  }
}

/** After a change, most layers are what they were: their sign on paper is kept with them. */
const signs = new WeakMap<Polygon, { onPaper: Polygon; zigzag: Spot[][] }>()

function signIn(cut: Polygon, onPaper: Polygon): Spot[][] {
  const before = signs.get(cut)
  if (before && isSame(before.onPaper, onPaper)) return before.zigzag
  const zigzag = insulation(onPaper)
  signs.set(cut, { onPaper, zigzag })
  return zigzag
}

const isLight = ({ role }: CutPart): boolean => role !== 'structure' && role !== 'unknown'

/** The colour of what is cut, when everything has the same. */
export const toneOf = ({ look, colour }: Look['cut']): string | undefined => (look === 'layers' ? undefined : look === 'empty' ? FILL.light : colour ?? FILL.whole)

/**
 * The fills and lines of cut material: bold around the structure and light between the layers, or the whole in one tone.
 * What `covers` it has its own line where they meet. Along a curve, a sliver can be left outside of it, thinner than `near`.
 */
export function cutMarks({ parts, whole }: CutShape, { look, colour }: Look['cut'], covers: readonly Polygon[] = [], near = 0): Mark[] {
  const edges = (ink: Ink, polygons: readonly Polygon[]): Mark[] => (covers.length === 0 ? outlines(ink, polygons)
    : polygons.flatMap(ringsOf).flatMap((ring) => partsOf([...ring, ring[0]!], covers, 'outside', near).map((points) => line(ink, points))))
  const filled = (polygon: Polygon, tone: string): Mark => ({ kind: 'area', ink: 'cut-fill', rings: ringsOf(polygon) as Spot[][], colour: tone })
  const tone = toneOf({ look, colour })
  if (tone) {
    return [
      ...whole.map((polygon) => filled(polygon, tone)),
      ...edges('cut', whole).map((edge) => (colour ? { ...edge, colour } : edge)),
    ]
  }
  const hasStructure = parts.some(({ role }) => role === 'structure')
  return [
    ...parts.map(({ role, polygon }) => role === 'unknown' ? { ...filled(polygon, WAITING), ink: 'incomplete' as const } : filled(polygon, role === 'structure' ? colour ?? FILL.structure : role === 'finish' ? FILL.finish : FILL.light)),
    ...parts.flatMap(({ zigzag }) => zigzag.map((points) => line('insulation', points))),
    ...parts.flatMap(({ role, polygon }) => edges(role === 'structure' ? 'cut' : 'far-edge', [polygon])),
    // Seen as a whole, the cut has a clear edge even where a light finish covers the structure.
    ...edges(hasStructure ? 'edge' : 'cut', whole),
  ]
}

export const outlines = (ink: Ink, polygons: readonly Polygon[]): Line[] =>
  polygons.flatMap((polygon) => ringsOf(polygon).map((ring) => line(ink, ring, true)))

/** The edges of shapes, where nothing covers them. */
export function edgesOutside(ink: Ink, polygons: readonly Polygon[], covers: readonly Polygon[], onPaper: (points: Spot[]) => Spot[]): Mark[] {
  return polygons.flatMap(ringsOf).flatMap((ring) =>
    partsOf([...ring, ring[0]!], covers, 'outside', ONE_CURVE).map((points) => line(ink, onPaper(points))))
}
