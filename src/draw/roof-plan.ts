import type { Point, Project } from '../core/types'
import { byId, heightOf } from '../core/values'
import { area, planWalls, type Polygon } from '../plan'
import { boxesMeet, boxOf as boxOfPoints } from '../plan/polygon'
import { polygonOf } from '../plan/rooms'
import { isSloped } from '../shapes/roofs'
import { edgesOutside } from './cut-marks'
import { withoutDoubles } from './doubles'
import { figureAlong } from './figure-along'
import { lookOf } from './look'
import { notesFor } from './notes'
import { boxOf, drawingOf, line } from './paper'
import { groundOf, WEIGHT } from './place'
import { roofLeftOut } from './plan-roofs'
import { floorLevel, signed } from './plan-rooms'
import { isPresented, plainMarks } from './presentation'
import { partsOf, region } from './region'
import { remakable } from './remake'
import { heightsOf, middleOf, roofSizes, slopeArrow } from './roof-figures'
import { sectionMarks } from './section-marks'
import { slopedRoofs, type PlanRoof, type RoofEdge } from './seen-roofs'
import { placesOn } from './sheets'
import { tooLargeFor } from './too-large'
import type { Drawing, Ink, Mark, NotYet, Spot } from './types'

/** Something that is seen from above. It hides what is lower. */
interface Seen {
  polygons: readonly Polygon[]
  high: number
  marks(hiding: readonly Polygon[]): Mark[]
}

/** The building seen from above, when it has sloped roofs: their lines, with the slopes and the heights. */
export function roofPlan(project: Project): Drawing | NotYet {
  const [id, title] = ['roof-plan', 'Plan de toiture'] as const
  const { built, waiting } = slopedRoofs(project)
  const { scales: { plan: scale }, style } = project.settings
  const missing = [
    ...(built.length + waiting.length === 0 ? ["Le bâtiment n'a pas de toit en pente."] : []),
    ...(scale === null ? ["Choisissez l'échelle des plans."] : []),
  ]
  if (missing.length > 0 || scale === null) return { id, title, missing }

  const mm = 1000 / scale
  const look = lookOf(style)
  const onPaper = (points: readonly Point[]) => points.map(([x, y]): Spot => [x * mm, y * mm])
  const shape = ({ outer, holes }: Polygon): Polygon => ({ outer: outer.map(([x, y]) => [x * mm, y * mm]), holes: holes.map((hole) => hole.map(([x, y]) => [x * mm, y * mm])) })
  const [flat, uprights] = [flatRoofs(project), uprightsSeen(project, onPaper)]
  const seen = [...built.map((roof) => slopedSeen(roof, onPaper)), ...flatSeen(project, onPaper), ...uprights].sort((a, b) => b.high - a.high)
  const building = withoutDoubles([
    ...seen.flatMap(({ marks }, i) => marks(seen.slice(0, i).flatMap(({ polygons }) => polygons))),
    ...waiting.flatMap(({ outline }) => (outline ? [line('incomplete', onPaper(outline.outer), true)] : [])),
  ])
  const box = boxOf(building)
  const tooLarge = tooLargeFor(project, 'ce plan', scale, box)
  if (tooLarge) return { id, title, missing: [tooLarge] }
  const dimensions = look.dimensions.show === 'none' ? [] : roofSizes(built, flat.flatMap((roof) => [roof.polygon, ...parapetsOf(roof, uprights)]), mm, box, look)
  const walls = [...built, ...waiting].map(({ roof }) => line('edge', onPaper(roof.outline.points), true))
  const sections = look.hides.has('section-marks') ? [] : sectionMarks(project, mm, walls, boxOf([...building, ...dimensions]), placesOn(project), look)
  const ground = groundOf(boxOf([...building, ...dimensions]))
  ground.add([...building, ...dimensions, ...sections], WEIGHT.opening)
  const placed = (marks: Mark[]): Mark[] => {
    ground.add(marks, WEIGHT.text)
    return marks
  }
  const figures = [
    ...(look.hides.has('levels') ? [] : [
      ...built.flatMap((roof) => heightsOf(roof).flatMap(({ height, from, to, isEnd }) =>
        placed(figureAlong(onPaper([from, to]) as [Spot, Spot], signed(Math.round(height * 100) / 100), 'level', ground, look, isEnd)))),
      ...flat.flatMap(({ polygon, top }) => (top === undefined ? [] : placed(floorLevel(top, shape(polygon), middleOf(shape(polygon)), ground, look)))),
    ]),
    ...built.flatMap(({ built: { surfaces }, taken }) => surfaces[0]!.flatMap(({ polygon, slope, rise }) =>
      (slope === 0 ? [] : placed(slopeArrow(shape(largestOf(region([polygon], taken)) ?? polygon), rise, slope, ground, look))))),
  ]
  const marks = [...building, ...dimensions, ...sections, ...figures]
  const roofs = [...built, ...waiting].map(({ roof }) => roof)
  const notes = notesFor(project, { elements: new Set(roofs.map((roof) => roof.id)), storeys: new Set(), levels: new Set(roofs.map(({ top }) => top.level)) }, waiting.map((one) => roofLeftOut(project, one)))
  return remakable(drawingOf({ id, title, scale, ...notes }, isPresented(project) ? plainMarks(marks) : marks), project, 'plan', roofPlan)
}

const largestOf = (polygons: readonly Polygon[]) => polygons.toSorted((a, b) => area(b) - area(a))[0]

type ToPaper = (points: readonly Point[]) => Spot[]

function slopedSeen({ roof, ceiling, highest, edges }: PlanRoof, onPaper: ToPaper): Seen {
  const inkOf = ({ kind }: RoofEdge): Ink => (kind === 'window' ? 'opening' : 'edge')
  const outline = polygonOf(roof.outline, roof.holes)!
  return {
    polygons: region(ceiling.map(({ polygon }) => polygon)), high: highest,
    marks: (hiding) => [
      // Where the walls are, under the overhangs.
      ...edgesOutside('hidden', [outline], hiding, onPaper),
      ...edges.flatMap((edge) => partsOf([[edge.from[0], edge.from[1]], [edge.to[0], edge.to[1]]], hiding, 'outside').map((points) => line(inkOf(edge), onPaper(points)))),
    ],
  }
}

interface FlatRoof {
  polygon: Polygon
  top: number | undefined
}

/** What rises above a flat roof, on it or around it. */
function parapetsOf({ polygon, top }: FlatRoof, uprights: readonly Seen[]): Polygon[] {
  const box = boxOfPoints(polygon.outer)
  return top === undefined ? [] : uprights.filter(({ high }) => high > top)
    .flatMap(({ polygons }) => polygons.filter(({ outer }) => boxesMeet(boxOfPoints(outer), box)))
}

const flatRoofs = (project: Project): FlatRoof[] => Object.values(project.elements).sort(byId).flatMap((element) => {
  const polygon = element.type === 'roof' && !isSloped(element) ? polygonOf(element.outline, element.holes) : null
  return polygon && element.type === 'roof' ? [{ polygon, top: heightOf(project, element.top) }] : []
})

function flatSeen(project: Project, onPaper: ToPaper): Seen[] {
  const plain = (ink: Ink, polygon: Polygon, top: number | undefined): Seen =>
    ({ polygons: [polygon], high: top ?? -Infinity, marks: (hiding) => edgesOutside(ink, [polygon], hiding, onPaper) })
  const slabs = Object.values(project.elements).flatMap((element) => (element.type === 'slab' ? [{ polygon: polygonOf(element.outline, element.holes), top: heightOf(project, element.top) }] : []))
  return [
    ...flatRoofs(project).map(({ polygon, top }) => plain('edge', polygon, top)),
    ...slabs.flatMap(({ polygon, top }) => (polygon ? [plain('far-edge', polygon, top)] : [])),
  ]
}

/** The tops of the walls and pillars that go up through a roof, or that stand in the open. Those that touch are one. */
function uprightsSeen(project: Project, onPaper: ToPaper): Seen[] {
  const tops = new Map<number, Polygon[]>()
  const add = (polygon: Polygon | null, high: number | undefined) => {
    if (polygon && high !== undefined) tops.set(high, [...(tops.get(high) ?? []), polygon])
  }
  for (const storey of Object.keys(project.storeys)) {
    for (const [id, shape] of planWalls(project, storey)) {
      const wall = project.elements[id]
      const high = wall?.type === 'wall' ? heightOf(project, wall.top) : undefined
      if (shape.ok) add(shape.cap?.outline ?? shape.outline, high)
    }
  }
  for (const element of Object.values(project.elements)) if (element.type === 'pillar') add(polygonOf(element.outline), heightOf(project, element.top))
  return [...tops].map(([high, outlines]) => {
    const polygons = region(outlines)
    return { polygons, high, marks: (hiding) => edgesOutside('edge', polygons, hiding, onPaper) }
  })
}
