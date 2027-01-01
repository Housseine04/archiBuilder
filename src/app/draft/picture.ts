import { squareMetres } from '../../core/french'
import { neighbour } from '../../core/storeys'
import type { Id, Item, Point, Project, SectionLine, Storey } from '../../core/types'
import { find } from '../../core/values'
import { symbolOf } from '../../draw/furniture'
import { line } from '../../draw/paper'
import { openingMarks, openingsOf } from '../../draw/plan-openings'
import { floorMarks, floorsOf } from '../../draw/plan-floors'
import { planStorey, type PlanStorey } from '../../draw/plan-storey'
import { structureMarks, structureOf } from '../../draw/plan-walls'
import { wayMarks, waysOf } from '../../draw/plan-ways'
import { region, ringsOf } from '../../draw/region'
import type { Mark, Spot } from '../../draw/types'
import type { ToolId } from '../../edit/types'
import { flatten, type RoomShape } from '../../plan'
import { boxOf, type Box, type Polygon } from '../../plan/polygon'
import { waitingOf } from './waiting'

/** The marks are those of a sheet at 1:50, in millimetres of paper for one metre. */
export const PAPER = 20

/** A text that keeps its size on the screen. */
export interface Label {
  at: Point
  /** The room it names. */
  id?: Id
  text: string
  /** A second line. */
  figure?: string
  look: 'room' | 'section' | 'unknown'
  isIncomplete: boolean
}

export interface Picture {
  marks: Mark[]
  labels: Label[]
  /** Around what is drawn, in metres. Null when there is nothing yet. */
  box: Box | null
}

/** A storey as the architect draws on it: what the sheets show, and also everything that is not complete. */
export function pictureOf(project: Project, storeyId: Id, rooms: ReadonlyMap<Id, RoomShape>): Picture {
  const storey = find(project.storeys, storeyId)
  if (!storey) return { marks: [], labels: [], box: null }
  const { planCut } = project.settings
  // As long as the height of the cut is not chosen, everything is drawn as if it were cut.
  const plan = planStorey(project, storey, planCut ?? Number.NaN, PAPER)
  const { of, onPaper } = plan
  const structure = structureOf(plan)
  const [terraces, inside] = [true, false].map((isTerrace) => of('room').filter(({ use }) => (use === 'terrace') === isTerrace).flatMap(({ id }) => rooms.get(id)?.boundary ?? [])) as [Polygon[], Polygon[]]
  const openings = openingsOf(project, structure.walls, plan.cut, { storey: storey.id, rooms: inside })
  const waiting = waitingOf(plan, structure)
  const marks = [
    ...floorMarks(plan, floorsOf(plan), terraces, [...structure.solid, ...structure.low]),
    ...of('footing').flatMap(({ outline, holes = [] }) => [outline, ...holes]).map((path) => line('hidden', onPaper(flatten(path, true)), true)),
    ...of('item').flatMap((item) => furniture(item, onPaper)),
    ...structureMarks(plan, structure, openings.filter(({ at }) => at === 'open').map(({ polygon }) => polygon)),
    ...openings.flatMap((opening) => openingMarks(project, opening, onPaper)),
    ...wayMarks({ ...plan, cut: planCut ?? Infinity }, waysOf(plan)),
    ...waiting.marks,
  ]
  const sections = Object.values(project.sections)
  const named = of('room').map(({ id, at, name, use }): Label => {
    const { area = null, boundary = null } = rooms.get(id) ?? {}
    const text = name || 'Sans nom'
    // A void has no area: all that it can miss is its contour.
    if (use === 'void') return { id, at, text, ...(!boundary && { figure: 'contour à fermer' }), look: 'room', isIncomplete: !boundary }
    return { id, at, text, figure: area === null ? 'surface à compléter' : squareMetres(area), look: 'room', isIncomplete: area === null }
  })
  return {
    marks: [...marks, ...sections.flatMap((section) => sectionMarks(section, onPaper))],
    labels: [...named, ...waiting.labels, ...sections.flatMap(sectionLabels)],
    box: boxOfMarks(marks, onPaper([...named.map(({ at }) => at), ...sections.flatMap(({ from, to }) => [from, to])])),
  }
}

/** Around some marks and some places on paper, in metres. Null when there is nothing. */
export function boxOfMarks(marks: readonly Mark[], places: readonly Spot[] = []): Box | null {
  const box = boxOf(places)
  const grow = (points: readonly Spot[]) => {
    for (const [x, y] of points) {
      if (x < box.minX) box.minX = x
      if (x > box.maxX) box.maxX = x
      if (y < box.minY) box.minY = y
      if (y > box.maxY) box.maxY = y
    }
  }
  for (const mark of marks) {
    if (mark.kind === 'line') grow(mark.points)
    else if (mark.kind === 'area') mark.rings.forEach(grow)
  }
  return box.minX > box.maxX ? null : { minX: box.minX / PAPER, minY: box.minY / PAPER, maxX: box.maxX / PAPER, maxY: box.maxY / PAPER }
}

const symbols = new WeakMap<Item, Mark[]>()

/** The sign of a piece of furniture on paper. It is kept with the piece, which most changes of the plan leave where it was. */
function furniture(item: Item, onPaper: PlanStorey['onPaper']): Mark[] {
  const marks = symbols.get(item) ?? (symbolOf(item) ?? []).map(({ points, closed }) => line('furniture', onPaper(points), closed))
  symbols.set(item, marks)
  return marks
}

/** The walls of the storey below, open where one passes through them. */
export function belowOf(project: Project, storeyId: Id): Mark[] {
  const under = storeyUnder(project, storeyId)
  if (!under) return []
  const plan = planStorey(project, under, project.settings.planCut ?? Number.NaN, PAPER)
  const { walls, pillars, thin } = structureOf(plan)
  const open = openingsOf(project, walls, plan.cut).filter(({ at }) => at === 'open').map(({ polygon }) => polygon)
  const solid = region([...walls.map(({ shape }) => shape.outline), ...pillars.map(({ polygon }) => polygon)], open)
  return [
    ...solid.map((polygon): Mark => ({ kind: 'area', ink: 'finish', rings: ringsOf(plan.shape(polygon)) })),
    ...thin.map(({ path }) => line('finish', plan.onPaper(path.points))),
  ]
}

/** Floors and roofs whole, for the tool that makes them: on the plan, the walls that stand on them cover their edges. */
export const coveredOf = (project: Project, storeyId: Id, tool: ToolId): Mark[] =>
  Object.values(project.elements).flatMap((element) => {
    if ((element.type !== 'slab' && element.type !== 'roof') || element.type !== tool || element.storey !== storeyId) return []
    return [element.outline, ...element.holes].map((path) => line('frame', flatten(path, true).map(([x, y]): Spot => [x * PAPER, y * PAPER]), true))
  })

export function storeyUnder(project: Project, storeyId: Id): Storey | undefined {
  const storey = find(project.storeys, storeyId)
  return storey && neighbour(project, storey, -1)
}

/** On paper, in millimetres. */
const STROKE = 9
const ARROW = { length: 5, width: 4 }
const DASHES = [14, 1.5, 2, 1.5]

/** Where a section cuts the building: thin from one end to the other, bold at both ends, with arrows towards what it shows. */
function sectionMarks({ from, to }: SectionLine, onPaper: PlanStorey['onPaper']): Mark[] {
  const [a, b] = onPaper([from, to]) as [Spot, Spot]
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  const [dx, dy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
  const at = ([x, y]: Spot, along: number, aside: number): Spot => [x + dx * along - dy * aside, y + dy * along + dx * aside]
  const dashes: Mark[] = []
  for (let gone = 0, i = 0; gone < length; i++) {
    const next = Math.min(length, gone + DASHES[i % DASHES.length]!)
    if (i % 2 === 0) dashes.push(line('dimension', [at(a, gone, 0), at(a, next, 0)]))
    gone = next
  }
  return [...dashes, ...([[a, 1], [b, -1]] as const).flatMap(([end, way]): Mark[] => [
    line('mark', [end, at(end, way * STROKE, 0)]),
    { kind: 'area', ink: 'mark', rings: [[end, at(end, way * ARROW.width, 0), at(end, (way * ARROW.width) / 2, ARROW.length)]] },
  ])]
}

/** In metres, from the end of the line to its name. */
const BESIDE = 0.35

function sectionLabels({ name, from, to }: SectionLine): Label[] {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  const [dx, dy] = [((to[0] - from[0]) / length) * BESIDE, ((to[1] - from[1]) / length) * BESIDE]
  const text = shortName(name)
  return [[from[0] - dx, from[1] - dy] as const, [to[0] + dx, to[1] + dy] as const].map((at) => ({ at, text, look: 'section', isIncomplete: false }))
}

/** "Coupe AA" is marked A at both ends. */
function shortName(name: string): string {
  const short = name.replace(/^coupe\s+/i, '')
  const half = short.slice(0, short.length / 2)
  return half + half === short ? half : short
}
