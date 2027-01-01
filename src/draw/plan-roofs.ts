import { neighbour } from '../core/storeys'
import { capital, elementName, metres } from '../core/french'
import type { Point, Project, Roof } from '../core/types'
import { find, heightOf } from '../core/values'
import type { Polygon } from '../plan'
import { polygonOf } from '../plan/rooms'
import { lowerThan } from '../roofs'
import { glazing } from '../roofs/glazing'
import type { Volume } from '../shapes/types'
import { goesThrough } from '../shapes/roofs'
import { crossSection } from './cross-section'
import { cutShape, outlines, type CutPart, type CutShape } from './cut-marks'
import { figureAlong } from './figure-along'
import type { Look } from './look'
import { line } from './paper'
import type { Ground } from './place'
import type { PlanStorey } from './plan-storey'
import type { PlanStructure } from './plan-walls'
import { isMissing, isProposed } from './project'
import { partsOf, region } from './region'
import { edgesAt, slopedRoofs, type PlanRoof, type RoofEdge, type WaitingRoof } from './seen-roofs'
import type { Ink, Mark, Spot } from './types'
import type { LeftOut } from './unknown'

/** What a plan shows of the sloped roofs. */
export interface PlanRoofs {
  /** What the plane cuts of them. */
  cut: CutShape
  /** Where a roof is under the plane: nothing else of the storey is seen there, except what goes up through this roof. */
  covers: Polygon[]
  marks: Mark[]
  /** The roofs that are drawn, and those that are not built yet. */
  shown: Roof[]
  waiting: WaitingRoof[]
}

interface Upright {
  polygon: Polygon
  top: number
}

/** Nothing else is on a storey of roofs, so it is seen from above instead of cut. */
export const isOfRoofs = ({ elements, storey }: PlanStorey): boolean =>
  elements.every((element) => element.storey !== storey.id || element.type === 'roof' || element.type === 'limit')

/** `floors` are those of the storey. */
export function roofsOf(plan: PlanStorey, structure: PlanStructure, floors: readonly Polygon[]): PlanRoofs {
  const { project, storey, of, onPaper, shape } = plan
  const { built, waiting } = slopedRoofs(project)
  const floor = heightOf(project, { level: storey.level }) ?? Number.NaN
  const height = isOfRoofs(plan) ? Infinity : floor + plan.cut
  const lower = neighbour(project, storey, -1)?.id
  const isOwn = ({ roof }: { roof: Roof }) => roof.storey === storey.id
  const isNear = (one: { roof: Roof }) => isOwn(one) || one.roof.storey === lower

  const through = built.filter(({ lowest, highest }) => lowest < height && highest > height)
  const under = built.filter((one) => one.highest <= height && isNear(one))
  const over = built.filter((one) => one.lowest >= height && isOwn(one))
  const own = waiting.filter(isNear)
  const overhead = of('slab', neighbour(project, storey, 1)?.id ?? '').flatMap(({ outline, holes }) => polygonOf(outline, holes) ?? [])

  const uprights = uprightsOf(plan, structure)
  const rising = (roof: PlanRoof) => uprights.filter(({ polygon, top }) => goesThrough(roof, polygon, top)).map(({ polygon }) => polygon)
  const parts = through.flatMap((one) => partsAt(project, one, height).flatMap((part) => region([part.polygon], rising(one)).map((polygon) => ({ ...part, polygon }))))
  const covers = region([...through, ...under.filter(isOwn)].flatMap((one) =>
    region(lowerThan(one.ceiling, height).loops.map(([outer = [], ...holes]) => ({ outer, holes })), rising(one))))
  const solid = [...region(structure.solid, covers), ...parts.map(({ polygon }) => polygon)]

  const edgesOn = (ink: Ink, edges: readonly RoofEdge[], hiding: readonly Polygon[]) => edges.flatMap(({ from, to }) =>
    partsOf([[from[0], from[1]], [to[0], to[1]]], hiding, 'outside').map((points) => line(ink, onPaper(points))))
  const shown = [...through, ...under, ...over]
  return {
    covers, cut: cutShape(parts, shape), shown: shown.map(({ roof }) => roof), waiting: own,
    marks: [
      ...[...through, ...under].flatMap((one) =>
        edgesOn(isOwn(one) || through.includes(one) ? 'edge' : 'far-edge', edgesAt(one.edges, height, 'under'), [...rising(one), ...(isOwn(one) ? [] : floors)])),
      ...[...through, ...over].flatMap(({ edges }) => edgesAt(edges, height, 'over')).flatMap((edge) =>
        // The floor above hides the ridge, but what hangs over is always shown.
        edgesOn('above', [edge], edge.kind === 'eaves' || edge.kind === 'verge' ? solid : [...solid, ...overhead])),
      ...through.flatMap((one) => glassAt(one, height, onPaper)),
      ...outlines('proposed', shown.filter(({ roof }) => isProposed(project, roof)).flatMap(({ roof }) => polygonOf(roof.outline, roof.holes) ?? []).map(shape)),
      ...outlines('incomplete', own.flatMap(({ outline }) => (outline ? [shape(outline)] : []))),
    ],
  }
}

function uprightsOf({ project, of }: PlanStorey, { walls }: PlanStructure): Upright[] {
  const all = [
    ...walls.map(({ wall: { top }, shape: { outline } }) => ({ polygon: outline, top })),
    ...of('pillar').map(({ outline, top }) => ({ polygon: polygonOf(outline), top })),
  ]
  return all.flatMap(({ polygon, top }) => {
    const height = heightOf(project, top)
    return polygon && height !== undefined ? [{ polygon, top: height }] : []
  })
}

/** What a plane cuts of a roof: its layers, and the dormers with their walls. */
function partsAt(project: Project, { roof, built, windows }: PlanRoof, height: number): CutPart[] {
  const layers = find(project.assemblies, roof.assembly)!.layers
  const layered = (volumes: readonly Volume[]) => volumes.flatMap((volume, i): CutPart[] => {
    const { role, name, material } = layers[i]!
    return sliced(volume, height).map((polygon) => ({ polygon, role, look: `${name} ${material ?? ''}` }))
  })
  return [...layered(built.layers), ...built.dormers.flatMap((dormer) => {
    const holes = windows.filter((window) => window.dormer === dormer && window.hole.low < height && height < window.hole.high).map(({ polygon }) => polygon)
    return [...layered(dormer.layers), ...region([...sliced(dormer.front, height), ...sliced(dormer.cheeks, height)], holes)
      .map((polygon): CutPart => ({ polygon, role: 'structure', look: '' }))]
  })]
}

/** The glass that a plane cuts: of the roof windows, and of the windows of the dormers. */
function glassAt({ built, windows }: PlanRoof, height: number, onPaper: (points: readonly Point[]) => Spot[]): Mark[] {
  return [
    ...built.windows.flatMap((hole) => Object.values(glazing(hole)).flatMap((volume) => sliced(volume, height))),
    ...windows.filter(({ hole }) => hole.low < height && height < hole.high).map(({ polygon }) => polygon),
  ].map(({ outer }) => line('opening', onPaper(outer), true))
}

/** What a level plane cuts of a volume, seen from above. */
function sliced({ positions, indices }: Volume, height: number): Polygon[] {
  const points = new Float64Array(positions)
  for (let i = 2; i < points.length; i += 3) points[i] = height - points[i]!
  return crossSection({ points, indices })
}

/** The line where the ceiling is just as high as the height from which the areas count, with this height. */
export const headroomMarks = (lines: ReadonlyArray<readonly [Point, Point]>, headroom: number, onPaper: (points: readonly Point[]) => Spot[], ground: Ground, look: Look): Mark[] =>
  lines.map((ends) => onPaper(ends) as [Spot, Spot]).flatMap((ends) => [line('hidden', ends), ...figureAlong(ends, `h = ${metres(headroom)}`, 'dimension', ground, look)])

/** What the notes of a plan say of a roof that is not built yet. */
export const roofLeftOut = (project: Project, { roof, reason }: WaitingRoof): LeftOut =>
  (isMissing(project, roof) ? { id: roof.id } : { id: roof.id, reason: `${capital(elementName(project, roof))} n'est pas dessiné : ${reason}.` })
