import { elementContent } from '../core/content'
import { highestPoint } from '../core/highest'
import type { Element, Id, Point, Project, Roof } from '../core/types'
import { boxesMeet, boxOf, type Box, type Polygon } from '../plan/polygon'
import { aboveCeiling, heightOn, roofOf, type BuiltRoof, type Surface } from '../roofs'
import { aboveArcEdge, arcEdgesOf, type ArcEdge } from './arc-edges'
import type { Block, Cutter } from './kit'
import type { Volume } from './types'
import { within } from './within'

/** A sloped roof that is built, as what stands under it meets it. */
export interface RoofOver {
  id: Id
  storey: Id
  box: Box
  /** Its underside, as far as its top goes. */
  ceiling: Surface
  arcEdges: ArcEdge[]
  /** The roof windows, where they are open in its underside. */
  windows: Polygon[]
  /** The lowest place of its underside, and its ridge. */
  lowest: number
  highest: number
  /** All that decides its volume, to know when it changes. */
  content: unknown
}

/** A height that is given to the millimetre can be this far from the ridge that it names. */
const NEAR = 1e-3

export const isSloped = (roof: Roof): boolean => Object.keys(roof.slopes).length > 0

export const roofsOver = (project: Project): RoofOver[] =>
  Object.values(project.elements).flatMap((roof) => {
    if (roof.type !== 'roof' || !isSloped(roof)) return []
    const answer = roofOf(project, roof)
    if (!answer.ok) return []
    const ceiling = coverOf(answer.made)
    return [{
      id: roof.id, storey: roof.storey, ceiling, arcEdges: arcEdgesOf(answer.made.form, ceiling), box: boxOfSurface(ceiling), content: elementContent(project, roof), ...spanOf(answer.made),
      windows: answer.made.windows.map(({ inside }) => ({ outer: inside.map(([x, y]): Point => [x, y]), holes: [] })),
    }]
  })

/** The heights between which a roof is: the lowest place of its underside, and its ridge. */
export const spanOf = (built: BuiltRoof): Pick<RoofOver, 'lowest' | 'highest'> => ({
  lowest: Math.min(...coverOf(built).flatMap((plane) => plane.polygon.outer.map((point) => heightOn(plane, point)))),
  highest: Math.max(...built.lines.flatMap(({ from, to }) => [from[2], to[2]])),
})

/** The highest point of the building, the ridges of its sloped roofs included. A ridge is calculated, so its height is given to the centimetre. */
export const topOfBuilding = (project: Project): number | null => highestPoint(project, (roof) => {
  const answer = roofOf(project, roof)
  return answer.ok ? Math.round(spanOf(answer.made).highest * 100) / 100 : null
})

/**
 * The roofs under which an upright part ends. Where one covers it, the part goes no higher than its underside, whatever its own top says.
 * A part that goes up past the ridge goes through the roof, as a chimney does.
 */
export const endingIt = (roofs: readonly RoofOver[], { outer }: Polygon, top: number): RoofOver[] =>
  roofs.filter(({ box, lowest, highest }) => top > lowest && top <= highest + NEAR && boxesMeet(box, boxOf(outer)))

/** Whether an upright part goes up through a roof, as a chimney does, or a gable that is higher than the roof. */
export const goesThrough = ({ ceiling, highest }: Pick<RoofOver, 'ceiling' | 'highest'>, { outer }: Polygon, top: number): boolean =>
  top > highest + NEAR && boxesMeet(boxOfSurface(ceiling), boxOf(outer))

/** A wall or a pillar that stands. `top` is that of the whole, when it is made of several parts. */
export interface Upright {
  id: Id
  polygon: Polygon
  low: number
  high: number
  top: number
}

/** Where the walls and the pillars meet the sloped roofs: what is taken from an element there, and all that decides it. */
export interface Meeting {
  content: unknown
  taken(): readonly Cutter[]
}

export function meetingOf(element: Element, uprights: readonly Upright[], roofs: readonly RoofOver[]): Meeting {
  if (element.type === 'roof') {
    const roof = roofs.find(({ id }) => id === element.id)
    const through = !roof ? [] : uprights.filter(({ polygon, top }) => goesThrough(roof, polygon, top)).map(({ polygon, low, high }): Block => ({ polygons: [polygon], low, high }))
    return { content: through, taken: () => through }
  }
  const own = uprights.filter(({ id }) => id === element.id)
  const over = roofs.filter((roof) => own.some(({ polygon, top }) => endingIt([roof], polygon, top).length > 0))
  return { content: over.map(({ content }) => content), taken: () => takenBy(over, Math.max(...own.map(({ top }) => top))) }
}

/** What these roofs take from a part that goes up to a height. */
export const takenBy = (roofs: readonly RoofOver[], top: number): Volume[] => roofs.flatMap(({ ceiling, arcEdges, highest }) => {
  const height = Math.max(top, highest) + 1
  return [aboveCeiling({ ceiling }, height), ...arcEdges.map((edge) => aboveArcEdge(edge, height))]
})

/** The same surface, that much lower. */
export const lowered = (surface: Surface, by: number): Surface => surface.map((plane) => ({ ...plane, level: plane.level - by }))

const boxOfSurface = (surface: Surface): Box => boxOf(surface.flatMap(({ polygon }) => polygon.outer))

/** Eaves cut at right angles to the slope leave the underside shorter than the top: what is under them ends where the underside would go on. */
export function coverOf({ form, surfaces, ceiling }: BuiltRoof): Surface {
  if (form.eaves !== 'square') return ceiling
  const depth = form.layers.reduce((sum, layer) => sum + layer, 0)
  const under = ceiling.map(({ polygon }) => polygon)
  return [...ceiling, ...surfaces[0]!.flatMap((plane) => without(plane.polygon, under).map((polygon) =>
    ({ ...plane, polygon, level: plane.level - depth / Math.cos((plane.slope * Math.PI) / 180) })))]
}

/** What is left of a shape outside of some others. */
const without = (shape: Polygon, others: readonly Polygon[]): Polygon[] => within([[shape], others], ([own, taken]) => own === 1 && taken === 0)
