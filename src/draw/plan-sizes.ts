import { segmentsOf } from '../core/path'
import type { Point, Project } from '../core/types'
import type { Polygon } from '../plan'
import { stationsOf, type Station } from '../shapes/ribbon'
import { arcChains, type Arc, type Row } from './arc-sizes'
import { chain, isReadable, rowOf, SMALLEST, stopsOf, strokeOf, type ChainPlace } from './chain'
import { between, printed, printedWithin } from './figures'
import type { Look } from './look'
import { boxOf, type Box } from './paper'
import { crossing, type Ground } from './place'
import { arcsOf, furthestOf, outerFaces, sameCurve, type OnCurve } from './plan-arcs'
import type { PlanOpening } from './plan-openings'
import type { PlanWall } from './plan-walls'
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
/** A line across a figure, compared with a line across a line. */
const OVER_FIGURE = 4
/** Space kept free at both ends of a chain. */
const CLEAR = 10
/** Lines this close are the same, in metres. */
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
}

/** What is measured around a building: its outside faces, the openings in the straight ones, and the curved walls. */
export interface Outside {
  edges: Edge[]
  bays: Bay[]
  arcs: Arc[]
}

export function outsideOf(project: Project, walls: readonly PlanWall[], openings: readonly PlanOpening[], rooms: readonly Polygon[]): Outside {
  const external = walls.filter(({ wall }) => wall.external)
  const isOnCurve = sameCurve(external)
  return {
    edges: region(external.map(({ shape }) => shape.outline)).flatMap(ringsOf).flatMap((ring, i) => edgesOf(ring, i * 1e6, isOnCurve)),
    bays: openings.filter(({ wall }) => wall.wall.external).flatMap((opening) => baysOf(project, opening, rooms)),
    arcs: arcsOf(project, external, openings, rooms),
  }
}

/**
 * The dimensions around the building: openings, breaks of the façade, and the whole length on each side of the sheet.
 * Walls that no side of the sheet faces have their own chain beside them, where it crosses the least.
 * `building` is what is already drawn, on paper, and `ground` what lies on the floor.
 */
export function outsideChains({ edges, bays, arcs }: Outside, building: readonly Mark[], ground: Ground, mm: number, look: Look): Mark[] {
  if (edges.length === 0) return []
  const [first, besideWall] = [FIRST, BESIDE_WALL].map((space) => space + look.size.dimension) as [number, number]
  const left = new Set(bays)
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
    const jambs = faced.flatMap((bay) => bay.jambs.map((jamb) => side.flat(jamb)[0]))
    return { side, rows: rowsWithin([breaks[0]!, breaks.at(-1)!], breaks, jambs, mm, look) }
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
    return clearest((away) => {
      const at: Spot = [edge.from[0] * mm + out[0] * away, edge.from[1] * mm + out[1] * away]
      return chain(stops, mm, { at, direction, reach: (isLeft ? 1 : -1) * (away - 2) }, look, { figures })
    })
  })
  /** As near to its wall as possible, where it crosses the least. */
  function clearest(chainAt: (away: number) => Mark[], most = Infinity): Mark[] {
    let best: { marks: Mark[]; weight: number } | undefined
    for (let further = 0; further <= Math.min(most, ASIDE * Math.max(1, look.texts)) && further * PULL < (best?.weight ?? Infinity); further++) {
      const marks = chainAt(besideWall + further)
      const weight = further * PULL + crossing(marks, ground) + OVER_FIGURE * crossing(marks.filter(({ kind }) => kind === 'text'), ground)
      if (!best || weight < best.weight) best = { marks, weight }
    }
    return best!.marks
  }
  beside.push(...arcs.flatMap((arc) => {
    const ends = [0, arc.length]
    const along = (arc.face * mm + arc.out * besideWall) / arc.radius
    return arcChains(arc, rowsWithin(ends, ends, arc.jambs, along, look), besideWall, mm, look, clearest)
  }))
  // The chains beside oblique walls stand between the building and the chains of the sides.
  const around = boxOf(beside)
  const boxes = building.map((mark) => boxOf([mark]))
  const sides = rowsOf.flatMap(({ side, rows }) => {
    const box = boxFacing(side, rows[0]!.stops, boxes, mm)
    const [drawn, passed] = [outermost(side, box), outermost(side, around)]
    return rows.flatMap(({ stops, figures }, i) => chain(stops, mm, sidePlace(side, drawn + Math.max(first, passed - drawn + strokeOf(0) + 1) + i * rowOf(look), strokeOf(i)), look, { figures }))
  })
  return [...beside, ...sides]
}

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
function baysOf(project: Project, { wall, from, to, lean }: PlanOpening, rooms: readonly Polygon[]): Bay[] {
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
