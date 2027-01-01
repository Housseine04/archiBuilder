import { holderOf } from '../../../core/ends'
import { decimal } from '../../../core/french'
import { flatten } from '../../../core/path'
import type { Bound, Element, Id, Point, Project, Wall } from '../../../core/types'
import { find, resolve } from '../../../core/values'
import { dot, minus, plus, times } from '../../../core/vectors'
import { placedWalls } from '../../../shapes/storeys'
import { FRAME, PAPER } from '../constants'
import { arrowsOf, compared, frameAround, type Frame } from './frame'
import { axisIn, placesIn, reachOf, type Measured } from './measured'
import { blank, type Dim, type Name, type Picture, type Shape, type Shapes, type Size } from './types'

/** Drawn whenever they are there. The others would only hide the walls, and show when the question is about them. */
const ALWAYS = new Set<Element['type']>(['pillar', 'lift'])

/** What is seen of a storey in plan. */
function planShapes(project: Project, storey: Id, asked: ReadonlySet<Id>): Shapes {
  const shapes = new Map<Id, Shape>()
  for (const [id, { shape }] of placedWalls(project, storey)) {
    if (!shape.ok) continue
    shapes.set(id, { solid: [shape.outline.outer, ...shape.outline.holes], gaps: [], lines: [] })
    for (const opening of [...shape.openings, ...shape.incomplete]) {
      shapes.set(opening.id, { solid: [], gaps: [opening.polygon.outer], lines: [], holder: id })
    }
  }
  for (const element of Object.values(project.elements)) {
    if (element.storey !== storey || !(ALWAYS.has(element.type) || asked.has(element.id))) continue
    if (element.type === 'stair') shapes.set(element.id, { solid: [], gaps: [], lines: stairLines(project, element) })
    else if (element.type === 'pillar') shapes.set(element.id, { solid: [flatten(element.outline, true)], gaps: [], lines: [] })
    else if ('outline' in element) shapes.set(element.id, { solid: [], gaps: [], lines: [element.outline, ...('holes' in element ? element.holes ?? [] : [])].map(closed) })
    else if (element.type === 'railing' || element.type === 'limit') shapes.set(element.id, { solid: [], gaps: [], lines: [flatten(element.path, false)] })
  }
  return shapes
}

const closed = (path: Wall['path']): Point[] => {
  const points = flatten(path, true)
  return points[0] ? [...points, points[0]] : points
}

/** Its centre line, and its two sides once its width is known. */
function stairLines(project: Project, { path, width }: Extract<Element, { type: 'stair' }>): Point[][] {
  const points = flatten(path, false)
  const half = (resolve(project, width) ?? 0) / 2
  const beside = (side: 1 | -1) => points.slice(1).flatMap((to, i) => {
    const from = points[i]!
    const [dx, dy] = minus(to, from)
    const size = Math.hypot(dx, dy) || 1
    const out = times([-dy / size, dx / size], half * side)
    return [plus(from, out), plus(to, out)]
  })
  return half > 0 ? [points, [...beside(1), ...beside(-1).reverse(), beside(1)[0]!]] : [points]
}

interface Line {
  axis: Point
  across: Point
  /** How far the figures stand across the axis, and whether that is beside what they measure. */
  at: number
  isBeside: boolean
  places: number[]
}

/** Where figures are written in a plan: through what they measure, or beside a length that lies on one line. */
function lineOf(project: Project, measured: Measured): Line | undefined {
  const axis = axisIn(project, measured)
  const places = axis && placesIn(project, measured, axis)
  if (!axis || axis === 'up' || !places) return undefined
  const across: Point = [-axis[1], axis[0]]
  const reaches = measured.bounds.flatMap((bound) => (bound === 'zero' ? [] : reachOf(project, bound, across) ?? []))
  const pairs = reaches.flatMap((_, i) => (i % 2 === 0 ? [[reaches[i]!, reaches[i + 1]!] as const] : []))
  const [low, high] = [Math.max(...pairs.map(([from]) => from)), Math.min(...pairs.map(([, to]) => to))]
  const isBeside = high - low < 0.3
  return { axis, across, places, at: (low + high) / 2, isBeside }
}

/** The outside of the wall that holds an opening or a length, as seen across the axis: there is room there. */
function outOf(project: Project, [bound]: readonly Bound[], across: Point): number {
  const element = bound && bound.kind !== 'level' ? find(project.elements, holderOf(bound)) : undefined
  const wall = element?.type === 'opening' ? find(project.elements, element.wall) : element
  if (wall?.type !== 'wall') return -1
  const [dx, dy] = minus(wall.path.points.at(-1)!, wall.path.points[0]!)
  return Math.sign(dot([dy, -dx], across)) || -1
}

interface Plan {
  storey: Id
  measured?: Measured | undefined
  asked: ReadonlySet<Id>
}

/** What is measured, before and after an answer. Undefined when nothing of it can be drawn in plan. */
export function planPicture(before: Project, after: Project | null, { storey, measured, asked }: Plan, size: Size): Picture | undefined {
  const shapes = planShapes(before, storey, asked)
  const next = after && planShapes(after, storey, asked)
  const was = measured && lineOf(before, measured)
  const is = measured && after ? lineOf(after, measured) : was
  const line = is ?? was
  const points = line
    ? [line, ...(was ? [was] : [])].flatMap(({ axis, across, at, places }) => places.map((place) => plus(times(axis, place), times(across, at))))
    : [...asked].flatMap((id) => pointsOf(next?.get(id) ?? shapes.get(id)))
  if (points.length === 0 || (measured && !line)) return undefined

  const frame = frameFor(points, size)
  const picture: Picture = { ...blank(size), ...compared(shapes, next, asked, frame), names: roomNames(before, storey, frame, size) }
  if (!line || !measured) return picture
  const side = line.isBeside ? outOf(before, measured.bounds as Bound[], line.across) : 0
  const stand = line.at + (side * (PAPER.dim + PAPER.aside / 2)) / frame.scale
  const spot = (place: number, at = stand) => frame.on(plus(times(line.axis, place), times(line.across, at)))
  picture.dims = line.places.slice(1).map((to, i): Dim => {
    const from = line.places[i]!
    return { from: spot(from), to: spot(to), text: decimal(Math.abs(to - from)), feet: side === 0 ? [] : [from, to].map((place) => [spot(place, line.at), spot(place)] as const) }
  })
  picture.arrows = is && was ? arrowsOf(was.places, is.places, (place) => spot(place, stand + ((side || -1) * PAPER.aside) / frame.scale)) : []
  picture.names = picture.names.filter(({ at }) => picture.dims.every((dim) => apart(at, dim)))
  return picture
}

function frameFor(points: readonly Point[], size: Size): Frame {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]
  const [left, right, low, high] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const space = Math.max(right - left, high - low) * FRAME.edge
  return frameAround([(left + right) / 2, (low + high) / 2], [Math.max(right - left + 2 * space, FRAME.plan), Math.max(high - low + 2 * space, FRAME.plan * (size.height / size.width))], size)
}

const pointsOf = (shape: Shape | undefined): Point[] => (shape ? [...shape.solid, ...shape.gaps, ...shape.lines].flat() : [])

function roomNames(project: Project, storey: Id, { on }: Frame, { width, height }: Size): Name[] {
  return Object.values(project.elements).flatMap((element): Name[] => {
    if (element.type !== 'room' || element.storey !== storey || !element.name) return []
    const [x, y] = on(element.at)
    const room = element.name.length * 3.4
    return x < room || x > width - room || y < PAPER.label || y > height - 6 ? [] : [{ at: [x, y], text: element.name, anchor: 'middle', tone: 'quiet' }]
  })
}

/** Whether a name stands clear of a figure. */
function apart([x, y]: Point, { from, to }: Dim): boolean {
  const [left, right] = [Math.min(from[0], to[0]) - 30, Math.max(from[0], to[0]) + 30]
  const [high, low] = [Math.min(from[1], to[1]) - PAPER.label, Math.max(from[1], to[1]) + PAPER.label]
  return x < left || x > right || y < high || y > low
}
