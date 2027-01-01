import { segmentsOf } from '../core/path'
import type { Point, Project, Wall } from '../core/types'
import { flatten, pathLength, type Polygon } from '../plan'
import { stationsOf, type Station } from '../shapes/ribbon'
import { arcChains, type Arc, type Row } from './arc-sizes'
import { chain, isReadable, rowOf, SMALLEST, stopsOf, strokeOf, type ChainPlace } from './chain'
import { between, printed, printedWithin } from './figures'
import type { Look } from './look'
import { boxOf, type Box } from './paper'
import { crossing, type Ground } from './place'
import { arcsOf, furthestOf, outerFaces, sameCurve, type OnCurve } from './plan-arcs'
import { facesOf, type PlanOpening } from './plan-openings'
import type { WaitingOpening } from './plan-waiting'
import type { PlanStructure, PlanWall } from './plan-walls'
import { region, ringsOf } from './region'
import type { Mark, Spot } from './types'

/**
 * On paper, in millimetres, without the height of the figures: from the drawing to the first chain, and from an oblique
 * or hidden wall to its own chain.
 */
const FIRST = 6.5
const BESIDE_WALL = 4
/** How much further from its wall such a chain may go with letters of the usual size, to leave the furniture of a terrace clear, and what a millimetre of it costs. */
const ASIDE = 30
const PULL = 0.5
/** A line across the chain or one of its figures, compared with a line across the thin lines towards the building. */
const IN_THE_WAY = 4
/** Space kept free at both ends of a chain. */
const CLEAR = 10
/** In metres: a step from the known jamb of an opening towards the one that is not. */
const STEP = 0.02
/** In metres: how far from the line of a wall another one may end and still stop at it. */
const REACHED = 0.05
const NEAR = 0.002
/** The short straight parts of a curve turn less than this from one to the next, in radians. */
const SMOOTH = Math.PI / 8 + 0.01

interface Edge {
  from: Point
  to: Point
  /** The same for the short straight parts that stand for one curve. */
  face: number
  isCurved: boolean
}

/** One side of the sheet. `flat` gives the distance along that side, and the distance away from it. */
interface Side {
  /** Direction of the outside. */
  out: Point
  flat(point: Point): Point
}

const SIDES: Side[] = [
  { out: [0, -1], flat: ([x, y]) => [x, y] },
  { out: [0, 1], flat: ([x, y]) => [x, -y] },
  { out: [-1, 0], flat: ([x, y]) => [y, x] },
  { out: [1, 0], flat: ([x, y]) => [y, -x] },
]

/** The part of an opening that follows one straight part of its wall, on the outside face. */
interface Bay {
  from: Point
  to: Point
  out: Point
  /** The ends that are ends of the opening, and not a corner of the wall. */
  jambs: Point[]
  /** What is beside the only jamb that is known, while the width is missing. */
  missing?: Point[]
}

/** What is measured around a building: its outside faces, the openings in the straight ones, and the curved walls. */
export interface Outside {
  edges: Edge[]
  bays: Bay[]
  arcs: Arc[]
  /** Corners that move once the thickness of a wall that ends there is known. */
  open: Point[]
  /** The line of each outside wall whose thickness is not known. */
  thin: Point[][]
}

export function outsideOf(project: Project, { walls, thin }: Pick<PlanStructure, 'walls' | 'thin'>, openings: readonly PlanOpening[], waiting: readonly WaitingOpening[], rooms: readonly Polygon[]): Outside {
  const external = walls.filter(({ wall }) => wall.external)
  const isOnCurve = sameCurve(external)
  return {
    edges: region(external.map(({ shape }) => shape.outline)).flatMap(ringsOf).flatMap((ring, i) => edgesOf(ring, i * 1e6, isOnCurve)),
    bays: [
      ...openings.filter(({ wall }) => wall.wall.external).flatMap((opening) => baysOf(project, opening, rooms)),
      ...waiting.flatMap((one) => startsOf(project, one, rooms)),
    ],
    arcs: arcsOf(project, external, openings, rooms),
    open: external.flatMap((one) => openCorners(one, thin)),
    thin: thin.filter((wall) => wall.external).map(({ path }) => flatten(path, false)),
  }
}

/** The corners at the ends of a wall that stop at a wall without thickness. */
function openCorners(one: PlanWall, thin: readonly Wall[]): Point[] {
  const { path } = one.wall
  const { left, right } = facesOf(one)
  const stations = stationsOf(path, 0, pathLength(path))
  return [stations[0]!, stations.at(-1)!].filter(({ at }) => thin.some((wall) => isOnLine(at, flatten(wall.path, false))))
    .flatMap(({ at: [x, y], left: [nx, ny] }) => [left, right].map((offset): Point => [x + nx * offset, y + ny * offset]))
}

const isOnLine = (point: Point, line: readonly Point[]) => line.slice(1).some((to, i) => {
  const from = line[i]!
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
  const t = Math.min(1, Math.max(0, ((point[0] - from[0]) * dx + (point[1] - from[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(point[0] - from[0] - t * dx, point[1] - from[1] - t * dy) < REACHED
})

/**
 * The dimensions around the building: openings, breaks of the façade, and the whole length on each side of the sheet.
 * Walls that no side of the sheet faces have their own chain beside them, where it crosses the least.
 * `building` is what is already drawn, on paper. The lines leave the furniture clear, and the figures everything that is drawn.
 */
export function outsideChains({ edges, bays, arcs, open, thin }: Outside, building: readonly Mark[], { lines, figures: covered }: { lines: Ground; figures: Ground }, mm: number, look: Look): Mark[] {
  if (edges.length === 0) return []
  const [first, besideWall] = [FIRST, BESIDE_WALL].map((space) => space + look.size.dimension) as [number, number]
  const left = new Set(bays)
  const isOpen = (point: Point) => open.some(([x, y]) => Math.hypot(point[0] - x, point[1] - y) < NEAR)
  const furthest = arcs.flatMap(furthestOf)

  const rowsOf = SIDES.map((side) => {
    const flat = edges.map((edge) => ({ ...edge, from: side.flat(edge.from), to: side.flat(edge.to) }))
    const ends = furthest.map((point) => side.flat(point)[0])
    const breaks = breaksOf(flat).map((place) => ends.find((end) => Math.abs(end - place) < NEAR) ?? place)
    const faced = bays.filter((bay) => {
      const isFacing = bay.out[0] * side.out[0] + bay.out[1] * side.out[1] > 0.9999
      const [[a, depth], [b]] = [side.flat(bay.from), side.flat(bay.to)]
      return isFacing && (nearestAt(flat, (a + b) / 2)?.depth ?? Infinity) > depth - NEAR
    })
    for (const bay of faced) left.delete(bay)
    // A stop is known as soon as one corner that stays where it is gives it.
    const placesOf = (wanted: boolean) => edges.filter(({ from }) => isOpen(from) === wanted).map(({ from }) => side.flat(from)[0])
    const sure = placesOf(false)
    const unsure = placesOf(true).filter((place) => !sure.some((one) => Math.abs(one - place) < NEAR))
    const hidden = thin.flat().map((point) => side.flat(point)[0])
    const seen = [breaks[0]!, breaks.at(-1)!] as const
    const whole = [Math.min(seen[0], ...hidden), Math.max(seen[1], ...hidden)]
    const opens = [...unsure, ...hidden.filter((place) => place < seen[0] - NEAR || place > seen[1] + NEAR)]
    const jambs = faced.flatMap((bay) => bay.jambs.map((jamb) => side.flat(jamb)[0]))
    const openTowards = waysFrom(faced, (point) => side.flat(point)[0])
    const rows = rowsWithin(seen, breaks, jambs, mm, look).slice(0, -1).filter(({ stops }) => hasLength(stops, opens))
    return { side, opens, openTowards, rows: [...rows, { stops: whole, figures: printed(between(whole)) }] }
  })

  const alone = [...left].map((bay) => ({ bay, edge: edges.find((edge) => liesOn(edge, bay)) })).filter(({ edge }) => edge !== undefined)
  const beside = [...new Set(alone.map(({ edge }) => edge!))].flatMap((edge) => {
    const own = alone.filter((one) => one.edge === edge).map(({ bay }) => bay)
    const length = Math.hypot(edge.to[0] - edge.from[0], edge.to[1] - edge.from[1])
    const direction: Point = [(edge.to[0] - edge.from[0]) / length, (edge.to[1] - edge.from[1]) / length]
    const along = ([x, y]: Point) => (x - edge.from[0]) * direction[0] + (y - edge.from[1]) * direction[1]
    const { out } = own[0]!
    const isLeft = direction[0] * out[1] - direction[1] * out[0] < 0
    const { stops, figures } = rowsWithin([0, length], [0, length], own.flatMap(({ jambs }) => jambs.map(along)), mm, look)[0]!
    const opens = [...(isOpen(edge.from) ? [0] : []), ...(isOpen(edge.to) ? [length] : [])]
    return clearest((away) => {
      const at: Spot = [edge.from[0] * mm + out[0] * away, edge.from[1] * mm + out[1] * away]
      return chain(stops, mm, { at, direction, reach: (isLeft ? 1 : -1) * (away - 2) }, look, { figures, open: opens, openTowards: waysFrom(own, along), ground: covered })
    })
  })
  /** As near to its wall as possible, where it crosses the least. */
  function clearest(chainAt: (away: number) => Mark[], most = Infinity): Mark[] {
    let best: { marks: Mark[]; weight: number } | undefined
    for (let further = 0; further <= Math.min(most, ASIDE * Math.max(1, look.texts)) && further * PULL < (best?.weight ?? Infinity); further++) {
      const marks = chainAt(besideWall + further)
      const weight = further * PULL + crossing(marks, lines) + IN_THE_WAY * crossing(marks.filter(({ kind }, i) => i === 0 || kind === 'text'), lines)
      if (!best || weight < best.weight) best = { marks, weight }
    }
    return best!.marks
  }
  beside.push(...arcs.flatMap((arc) => {
    const ends = [0, arc.length]
    const along = (arc.face * mm + arc.out * besideWall) / arc.radius
    return arcChains(arc, rowsWithin(ends, ends, arc.jambs, along, look), besideWall, mm, look, covered, clearest)
  }))
  // The chains beside oblique walls stand between the building and the chains of the sides.
  const around = boxOf(beside)
  const boxes = building.map((mark) => boxOf([mark]))
  const sides = rowsOf.flatMap(({ side, rows, opens, openTowards }) => {
    const box = boxFacing(side, rows[0]!.stops, boxes, mm)
    const [drawn, passed] = [outermost(side, box), outermost(side, around)]
    return rows.flatMap(({ stops, figures }, i) => chain(stops, mm, sidePlace(side, drawn + Math.max(first, passed - drawn + strokeOf(0) + 1) + i * rowOf(look), strokeOf(i)), look, { figures, open: opens, openTowards: i === rows.length - 1 ? [] : openTowards }))
  })
  return [...beside, ...sides]
}

/** The jambs from which the width of an opening is missing, and the way in which it goes along a chain. */
const waysFrom = (bays: readonly Bay[], along: (point: Point) => number): { at: number; way: 1 | -1 }[] => bays.flatMap(({ jambs: [jamb], missing = [] }) =>
  missing.map((beside) => ({ at: along(jamb!), way: along(beside) > along(jamb!) ? 1 : -1 })))

/** Whether one length at least of a row is known. */
const hasLength = (row: readonly number[], opens: readonly number[]) =>
  row.slice(1).some((to, i) => [row[i]!, to].every((stop) => !opens.some((open) => Math.abs(open - stop) < NEAR)))

/** The chains that can be read along one length, from the one with the most stops to the whole. What they print agrees. */
function rowsWithin(whole: readonly number[], breaks: readonly number[], jambs: readonly number[], mm: number, look: Look): Row[] {
  // Where a jamb stands at a break, the break is the stop, so that every chain has it.
  const all = stopsOf([...breaks, ...jambs.filter((jamb) => jamb > whole[0]! && jamb < whole[1]! && breaks.every((at) => Math.abs(at - jamb) > SMALLEST))])
  const wholeRow = { stops: whole, figures: printed(between(whole)) }
  const broken = { stops: breaks, figures: printed(between(breaks), wholeRow.figures[0]) }
  const full = { stops: all, figures: printedWithin(all, broken.stops, broken.figures) }
  return [
    ...[full, broken].filter(({ stops, figures }, i) => (i === 0 || stops.length < all.length) && stops.length > 2 && isReadable(stops, mm, look, figures)),
    wholeRow,
  ]
}

/** The sides of a ring. Those that follow each other along a curve are one face. */
function edgesOf(ring: readonly Point[], first: number, isOnCurve: OnCurve): Edge[] {
  const isSmooth = ring.map((at, i) => {
    const [before, after] = [ring.at(i - 1)!, ring[(i + 1) % ring.length]!]
    return turnAt(before, at, after) < SMOOTH && isOnCurve(before, at, after)
  })
  const start = Math.max(0, isSmooth.indexOf(false))
  let face = first
  return ring.map((_, i): Edge => {
    const at = (start + i) % ring.length
    const next = (at + 1) % ring.length
    if (i > 0 && !isSmooth[at]) face += 1
    return { from: ring[at]!, to: ring[next]!, face, isCurved: isSmooth[at]! || isSmooth[next]! }
  })
}

/** The angle between two sides that follow each other, in radians. */
function turnAt([ax, ay]: Point, [x, y]: Point, [bx, by]: Point): number {
  const [ux, uy, vx, vy] = [x - ax, y - ay, bx - x, by - y]
  return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy))
}

/** What stands between the building and a chain. What lies further along that side does not push the chain away. */
function boxFacing({ out: [ox] }: Side, stops: readonly number[], boxes: readonly Box[], mm: number): Box {
  const [from, to] = [stops[0]! * mm - CLEAR, stops.at(-1)! * mm + CLEAR]
  const facing = boxes.filter(({ minX, minY, maxX, maxY }) => (ox === 0 ? maxX > from && minX < to : maxY > from && minY < to))
  return {
    minX: Math.min(...facing.map(({ minX }) => minX)), minY: Math.min(...facing.map(({ minY }) => minY)),
    maxX: Math.max(...facing.map(({ maxX }) => maxX)), maxY: Math.max(...facing.map(({ maxY }) => maxY)),
  }
}

/** How far a box goes towards a side of the sheet. */
const outermost = ({ out: [ox, oy] }: Side, { minX, minY, maxX, maxY }: Box): number => (oy !== 0 ? (oy < 0 ? -minY : maxY) : ox < 0 ? -minX : maxX)

/** The place of a chain on one side of the sheet, `distance` measured like `outermost`. */
const sidePlace = ({ out: [ox, oy] }: Side, distance: number, stroke: number): ChainPlace =>
  (oy !== 0 ? { at: [0, oy * distance], direction: [1, 0], reach: -oy * stroke } : { at: [ox * distance, 0], direction: [0, 1], reach: ox * stroke })

/** The nearest edge to one side of the sheet, at a distance along that side. */
function nearestAt(edges: readonly Edge[], at: number): { edge: Edge; depth: number } | undefined {
  let best: { edge: Edge; depth: number } | undefined
  for (const edge of edges) {
    const { from: [a, da], to: [b, db] } = edge
    if (a === b || at < Math.min(a, b) || at > Math.max(a, b)) continue
    const depth = da + ((db - da) * (at - a)) / (b - a)
    if (!best || depth < best.depth) best = { edge, depth }
  }
  return best
}

/** Where the face that is seen from a side changes, both ends included. */
function breaksOf(edges: readonly Edge[]): number[] {
  const places = stopsOf(edges.map(({ from }) => from[0]))
  let last: Edge | undefined
  return places.filter((place, i) => {
    const next = places[i + 1]
    const edge = next === undefined ? undefined : nearestAt(edges, (place + next) / 2)?.edge
    const isBreak = i === 0 || next === undefined || !edge || !last || !isSameLine(last, edge)
    last = edge
    return isBreak
  })
}

const distanceTo = ({ from, to }: Edge, [x, y]: Point) =>
  Math.abs((to[0] - from[0]) * (y - from[1]) - (to[1] - from[1]) * (x - from[0])) / Math.hypot(to[0] - from[0], to[1] - from[1])

/** A straight face stops where a curve begins, even when the curve goes on in its direction. */
const isSameLine = (a: Edge, b: Edge) => a.face === b.face || (!a.isCurved && !b.isCurved && distanceTo(a, b.from) < NEAR && distanceTo(a, b.to) < NEAR)

function liesOn(edge: Edge, bay: Bay): boolean {
  if (distanceTo(edge, bay.from) > NEAR || distanceTo(edge, bay.to) > NEAR) return false
  const middle: Point = [(bay.from[0] + bay.to[0]) / 2, (bay.from[1] + bay.to[1]) / 2]
  const [dx, dy] = [edge.to[0] - edge.from[0], edge.to[1] - edge.from[1]]
  const t = ((middle[0] - edge.from[0]) * dx + (middle[1] - edge.from[1]) * dy) / (dx * dx + dy * dy)
  return t >= 0 && t <= 1
}

/** An opening that turns around a corner gives one bay for each wall face. A curved wall has no length that a straight chain can give. */
function baysOf(project: Project, { wall, from, to, lean }: Pick<PlanOpening, 'wall' | 'from' | 'to' | 'lean'>, rooms: readonly Polygon[]): Bay[] {
  let start = 0
  return segmentsOf(wall.wall.path, false).flatMap(({ length, arc }): Bay[] => {
    const [first, last] = [Math.max(from, start), Math.min(to, start + length)]
    const [hasStart, hasEnd] = [from > start - NEAR, to < start + length + NEAR]
    start += length
    if (arc || last - first <= NEAR) return []
    const [a, b] = stationsOf(wall.wall.path, first, last) as [Station, Station]
    const middle: Point = [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2]
    const jambs = stationsOf(wall.wall.path, first, last, [hasStart ? lean[0] : 0, hasEnd ? lean[1] : 0])
    return outerFaces(project, wall, { at: middle, left: a.left }, rooms).map(({ offset, out }) => {
      const ends = jambs.map(({ at, left: [nx, ny] }): Point => [at[0] + nx * offset, at[1] + ny * offset]) as [Point, Point]
      return { from: ends[0], to: ends[1], out, jambs: [...(hasStart ? [ends[0]] : []), ...(hasEnd ? [ends[1]] : [])] }
    })
  })
}

/** An opening whose width is missing: its known jamb is a stop, and what is beyond it has no length. */
function startsOf(project: Project, { drawn, known: [at], ways }: WaitingOpening, rooms: readonly Polygon[]): Bay[] {
  if (!drawn?.wall.external || ways.length === 0) return []
  const [first, last] = [ways.includes(-1) ? at! - STEP : at!, ways.includes(1) ? at! + STEP : at!]
  return baysOf(project, { wall: drawn, from: first, to: last, lean: [0, 0] }, rooms).map(({ from, to, out }) => {
    const middle: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]
    const jamb = ways.length === 2 ? middle : ways[0] === 1 ? from : to
    return { from, to, out, jambs: [jamb], missing: [...(ways.includes(-1) ? [from] : []), ...(ways.includes(1) ? [to] : [])] }
  })
}
