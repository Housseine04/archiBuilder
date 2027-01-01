import { segmentsOf } from '../core/path'
import type { Point, Project, Wall } from '../core/types'
import { flatten, pathLength, type Polygon } from '../plan'
import { contains } from '../plan/polygon'
import { stationsOf } from '../shapes/ribbon'
import { outdoorSides } from '../shapes/storeys'
import { chain, isReadable, rowOf, stopsOf } from './chain'
import type { Look } from './look'
import { boxOf, type Box } from './paper'
import { crossing, type Ground } from './place'
import { cornersOf, facesOf, type PlanOpening } from './plan-openings'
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
/** Length of the thin lines of a chain towards the building. */
const REACH = 3
/** In metres: how far beyond a face a point is looked at, and how close two lines are the same. */
const BEYOND = 0.05
const NEAR = 0.002
/** The short straight parts of a curve turn less than this from one to the next, in radians. */
const SMOOTH = Math.PI / 8 + 0.01

interface Edge {
  from: Point
  to: Point
  /** The same for the short straight parts that stand for one curve. */
  face: number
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

/** What is measured around a building: its outside faces, and the openings in them. */
export interface Outside {
  edges: Edge[]
  bays: Bay[]
  /** Corners that move once the thickness of a wall that ends there is known. */
  open: Point[]
  /** The line of each outside wall whose thickness is not known. */
  thin: Point[][]
}

export function outsideOf(project: Project, { walls, thin }: Pick<PlanStructure, 'walls' | 'thin'>, openings: readonly PlanOpening[], rooms: readonly Polygon[]): Outside {
  const external = walls.filter(({ wall }) => wall.external)
  const isOnCurve = curvesOf(external)
  return {
    edges: region(external.map(({ shape }) => shape.outline)).flatMap(ringsOf).flatMap((ring, i) => edgesOf(ring, i * 1e6, isOnCurve)),
    bays: openings.filter(({ wall }) => wall.wall.external).flatMap((opening) => baysOf(project, opening, rooms)),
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
  return Math.hypot(point[0] - from[0] - t * dx, point[1] - from[1] - t * dy) < BEYOND
})

/**
 * The dimensions around the building: openings, breaks of the façade, and the whole length on each side of the sheet.
 * Walls that no side of the sheet faces have their own chain beside them, where it crosses the least.
 * `box` is what is already drawn, on paper. The lines leave the furniture clear, and the figures everything that is drawn.
 */
export function outsideChains({ edges, bays, open, thin }: Outside, box: Box, { lines, figures }: { lines: Ground; figures: Ground }, mm: number, look: Look): Mark[] {
  if (edges.length === 0) return []
  const [first, besideWall] = [FIRST, BESIDE_WALL].map((space) => space + look.size.dimension) as [number, number]
  const left = new Set(bays)
  const isOpen = (point: Point) => open.some(([x, y]) => Math.hypot(point[0] - x, point[1] - y) < NEAR)

  const rowsOf = SIDES.map((side) => {
    const flat = edges.map(({ from, to, face }) => ({ from: side.flat(from), to: side.flat(to), face }))
    const breaks = breaksOf(flat)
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
    const all = [Math.min(breaks[0]!, ...hidden), Math.max(breaks.at(-1)!, ...hidden)]
    const opens = [...unsure, ...hidden.filter((place) => place < breaks[0]! - NEAR || place > breaks.at(-1)! + NEAR)]
    const jambs = faced.flatMap((bay) => bay.jambs.map((jamb) => side.flat(jamb)[0]))
    const rows = [stopsOf([...breaks, ...jambs]), breaks].filter((row, i, list) => (i === 0 || row.length < list[0]!.length) && row.length > 2 && isReadable(row, mm, look) && hasLength(row, opens))
    return { side, rows: [...rows, all], opens }
  })

  const alone = [...left].map((bay) => ({ bay, edge: edges.find((edge) => liesOn(edge, bay)) })).filter(({ edge }) => edge !== undefined)
  const beside = [...new Set(alone.map(({ edge }) => edge!))].flatMap((edge) => {
    const own = alone.filter((one) => one.edge === edge).map(({ bay }) => bay)
    const length = Math.hypot(edge.to[0] - edge.from[0], edge.to[1] - edge.from[1])
    const direction: Point = [(edge.to[0] - edge.from[0]) / length, (edge.to[1] - edge.from[1]) / length]
    const along = ([x, y]: Point) => (x - edge.from[0]) * direction[0] + (y - edge.from[1]) * direction[1]
    const { out } = own[0]!
    const isLeft = direction[0] * out[1] - direction[1] * out[0] < 0
    const stops = stopsOf([0, ...own.flatMap(({ jambs }) => jambs.map(along)), length])
    const opens = [...(isOpen(edge.from) ? [0] : []), ...(isOpen(edge.to) ? [length] : [])]
    const chainAt = (away: number) => {
      const at: Spot = [edge.from[0] * mm + out[0] * away, edge.from[1] * mm + out[1] * away]
      return chain(isReadable(stops, mm, look) ? stops : [0, length], mm, { at, direction, reach: (isLeft ? 1 : -1) * (away - 2) }, look, { open: opens, ground: figures })
    }
    let best: { marks: Mark[]; weight: number } | undefined
    for (let further = 0; further <= ASIDE * Math.max(1, look.texts) && further * PULL < (best?.weight ?? Infinity); further++) {
      const marks = chainAt(besideWall + further)
      const weight = further * PULL + crossing(marks, lines) + IN_THE_WAY * crossing(marks.filter(({ kind }, i) => i === 0 || kind === 'text'), lines)
      if (!best || weight < best.weight) best = { marks, weight }
    }
    return best!.marks
  })
  // The chains beside oblique walls stand between the building and the chains of the sides.
  const around = boxOf(beside)
  const sides = rowsOf.flatMap(({ side, rows, opens }) => {
    const [drawn, passed] = [sidePlace(side, box, 0), sidePlace(side, around, 0)].map(({ at }) => at[0] * side.out[0] + at[1] * side.out[1]) as [number, number]
    return rows.flatMap((row, i) => chain(row, mm, sidePlace(side, box, Math.max(first, passed - drawn + REACH + 1) + i * rowOf(look)), look, { open: opens }))
  })
  return [...beside, ...sides]
}

/** Whether one length at least of a row is known. */
const hasLength = (row: readonly number[], opens: readonly number[]) =>
  row.slice(1).some((to, i) => [row[i]!, to].every((stop) => !opens.some((open) => Math.abs(open - stop) < NEAR)))

/** Whether a point of an outline lies inside a curve, and not at one of its ends. */
function curvesOf(walls: readonly PlanWall[]): (point: Point) => boolean {
  const arcs = walls.flatMap((one) => {
    const { left, right } = facesOf(one)
    return segmentsOf(one.wall.path, false).flatMap(({ arc }) => (arc ? [{ ...arc, reach: Math.max(Math.abs(left), Math.abs(right)) }] : []))
  })
  return ([x, y]) => arcs.some(({ centre: [cx, cy], radius, start, sweep, reach }) => {
    const turned = ((Math.atan2(y - cy, x - cx) - start) * Math.sign(sweep)) % (2 * Math.PI)
    const along = (turned < 0 ? turned + 2 * Math.PI : turned) * radius
    return Math.abs(Math.hypot(x - cx, y - cy) - radius) < reach + NEAR && along > NEAR && along < Math.abs(sweep) * radius - NEAR
  })
}

/** The sides of a ring. Those that follow each other along a curve are one face. */
function edgesOf(ring: readonly Point[], first: number, isOnCurve: (point: Point) => boolean): Edge[] {
  const isSmooth = ring.map((at, i) => isOnCurve(at) && turnAt(ring.at(i - 1)!, at, ring[(i + 1) % ring.length]!) < SMOOTH)
  const start = Math.max(0, isSmooth.indexOf(false))
  let face = first
  return ring.map((_, i): Edge => {
    const at = (start + i) % ring.length
    if (i > 0 && !isSmooth[at]) face += 1
    return { from: ring[at]!, to: ring[(at + 1) % ring.length]!, face }
  })
}

/** The angle between two sides that follow each other, in radians. */
function turnAt([ax, ay]: Point, [x, y]: Point, [bx, by]: Point): number {
  const [ux, uy, vx, vy] = [x - ax, y - ay, bx - x, by - y]
  return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy))
}

function sidePlace({ out: [ox, oy] }: Side, box: Box, distance: number): { at: Spot; direction: Spot; reach: number } {
  if (oy !== 0) return { at: [0, oy < 0 ? box.minY - distance : box.maxY + distance], direction: [1, 0], reach: -oy * REACH }
  return { at: [ox < 0 ? box.minX - distance : box.maxX + distance, 0], direction: [0, 1], reach: ox * REACH }
}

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

const isSameLine = (a: Edge, b: Edge) => a.face === b.face || distanceTo(a, b.from) < NEAR && distanceTo(a, b.to) < NEAR

function liesOn(edge: Edge, bay: Bay): boolean {
  if (distanceTo(edge, bay.from) > NEAR || distanceTo(edge, bay.to) > NEAR) return false
  const middle: Point = [(bay.from[0] + bay.to[0]) / 2, (bay.from[1] + bay.to[1]) / 2]
  const [dx, dy] = [edge.to[0] - edge.from[0], edge.to[1] - edge.from[1]]
  const t = ((middle[0] - edge.from[0]) * dx + (middle[1] - edge.from[1]) * dy) / (dx * dx + dy * dy)
  return t >= 0 && t <= 1
}

/** An opening that turns around a corner gives one bay for each wall face. */
function baysOf(project: Project, { wall, from, to }: PlanOpening, rooms: readonly Polygon[]): Bay[] {
  const { left, right } = facesOf(wall)
  const { path } = wall.wall
  const stops = [from, ...cornersOf(path).filter((at) => at > from + NEAR && at < to - NEAR), to]
  return stops.slice(1).flatMap((end, i): Bay[] => {
    const stations = stationsOf(path, stops[i]!, end)
    // A curved wall has no length that a straight chain can give.
    if (stations.length !== 2) return []
    const [a, b] = stations as [(typeof stations)[0], (typeof stations)[0]]
    const [nx, ny] = a.left
    const middle: Point = [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2]
    const isInside = (offset: number) => rooms.some((room) => contains(room, [middle[0] + nx * offset, middle[1] + ny * offset]))
    const [isLeftInside, isRightInside] = [isInside(left + BEYOND), isInside(right - BEYOND)]
    // Before the rooms are closed, the walls around the storey tell which face is outside.
    const outdoors = isLeftInside || isRightInside ? undefined : outdoorSides(project, wall.wall.storey).get(wall.wall.id)
    const isOutside = outdoors && (outdoors.left || outdoors.right) ? outdoors : { left: !isLeftInside, right: !isRightInside }
    const faces = [...(isOutside.left ? [[left, 1] as const] : []), ...(isOutside.right ? [[right, -1] as const] : [])]
    return faces.map(([offset, sign]) => {
      const face = ({ at }: { at: Point }): Point => [at[0] + nx * offset, at[1] + ny * offset]
      const ends = [face(a), face(b)] as const
      const jambs = [...(i === 0 ? [ends[0]] : []), ...(i === stops.length - 2 ? [ends[1]] : [])]
      return { from: ends[0], to: ends[1], out: [nx * sign, ny * sign], jambs }
    })
  })
}
