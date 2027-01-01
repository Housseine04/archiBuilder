import { sizesOf } from '../core/opening'
import type { Id, Opening, Path, Point, Project } from '../core/types'
import { find, heightOf } from '../core/values'
import { pathLength, type Polygon } from '../plan'
import type { Lean } from '../plan/body'
import { contains } from '../plan/polygon'
import { polygonOf } from '../plan/rooms'
import { DOOR, FRAME } from '../shapes/display'
import { ledgeOf } from '../shapes/ledges'
import { seatIn } from '../shapes/openings'
import { clearOf, leafPanel, spansBetween, uprightsOf } from '../shapes/panes'
import { ribbon, stationsOf, type Station } from '../shapes/ribbon'
import { line, type Line } from './paper'
import { FILL, WAITING } from './cut-marks'
import type { PlanWall } from './plan-walls'
import { isProposed } from './project'
import { partsOf, ringsOf } from './region'
import type { Ink, Mark, Spot } from './types'

/** Half the width of the white strip under the dashes of a high or a low window, in millimetres of paper. */
const CLEARED = 0.3
/** Heights this close are the same, and how far from a wall one looks at what is beside it, in metres. */
const NEAR = 1e-4
const BESIDE = 0.02

export interface PlanOpening {
  opening: Opening
  wall: PlanWall
  /** Through the whole wall. */
  polygon: Polygon
  from: number
  to: number
  lean: Lean
  /** `open`: the cut passes between its sill and its head. */
  at: 'open' | 'higher' | 'lower' | 'unknown'
}

type ToPaper = (points: readonly Point[]) => Spot[]

/** A storey and the rooms from which its openings are seen. */
interface Seen {
  storey: Id
  rooms: readonly Polygon[]
}

/** The openings of the walls that are cut. With `seen`, without those that only the plan of a higher storey shows. */
export function openingsOf(project: Project, walls: readonly PlanWall[], cut: number, seen?: Seen): PlanOpening[] {
  return walls.filter(({ at }) => at !== 'below').flatMap((wall) => {
    const at = (sill: number, head: number): PlanOpening['at'] =>
      wall.base === undefined ? 'unknown' : wall.base + sill > cut ? 'higher' : wall.base + head < cut ? 'lower' : 'open'
    const known = wall.shape.openings.map((one) => ({ ...one, at: at(one.sill, one.head) }))
    const unknown = wall.shape.incomplete.map((one) => ({ ...one, at: 'unknown' as const }))
    return [...known, ...unknown].flatMap(({ id, polygon, from, to, lean, at }): PlanOpening[] => {
      const opening = find(project.elements, id)
      const one = opening?.type === 'opening' ? { opening, wall, polygon, from, to, lean, at } : undefined
      return one && !(seen && at === 'higher' && isOverFloor(project, one, cut, seen)) ? [one] : []
    })
  })
}

/** Whether the floor of another storey keeps an opening from being seen from this one: it belongs to the plan of that storey. */
function isOverFloor(project: Project, { opening, wall, from, to }: PlanOpening, cut: number, { storey, rooms }: Seen): boolean {
  const bottom = heightOf(project, wall.wall.base)
  const { sill } = sizesOf(project, opening)
  if (bottom === undefined || wall.base === undefined || sill === undefined) return false
  const floors = Object.values(project.elements).flatMap((element) => {
    const top = element.type === 'slab' && element.storey !== storey ? heightOf(project, element.top) : undefined
    const isBetween = top !== undefined && top > bottom - wall.base! + cut && top <= bottom + sill + NEAR
    return isBetween && element.type === 'slab' ? polygonOf(element.outline, element.holes) ?? [] : []
  })
  if (floors.length === 0) return false
  const { at: [x, y], left: [nx, ny] } = stationsOf(wall.wall.path, (from + to) / 2, to)[0]!
  const { left, right } = facesOf(wall)
  const sides = [left + BESIDE, right - BESIDE].map((offset): Point => [x + nx * offset, y + ny * offset])
  const isCovered = (point: Point) => floors.some((floor) => contains(floor, point))
  // A balcony covers the outside, and leaves a window over a double height to be seen from inside.
  return sides.some(isCovered) && !sides.some((point) => !isCovered(point) && rooms.some((room) => contains(room, point)))
}

/** Where the middle of the frame stands in the thickness of a wall, as in 3D. */
function frameOf(project: Project, opening: Opening, { wall, shape, assembly }: PlanWall): number {
  const { left, right } = seatIn(opening, wall, shape.offsets, find(project.assemblies, assembly)!.layers)
  return (left + right) / 2
}

/** Offsets of the two faces of a wall, to the left of its path. */
export const facesOf = ({ shape: { offsets } }: Pick<PlanWall, 'shape'>): { left: number; right: number } => ({ left: offsets[0]!, right: offsets.at(-1)! })

interface Shown {
  /** The leaves of the doors, with the place that they need. */
  hasLeaves?: boolean
  /** The colour of the walls, when they are drawn in one tone. */
  tone?: string | undefined
  /** The colour of their structure, when their layers are drawn. */
  structure?: string | undefined
}

/** An opening in its wall. */
export function openingMarks(project: Project, one: PlanOpening, onPaper: ToPaper, { hasLeaves = true, tone, structure = FILL.structure }: Shown = {}): Mark[] {
  const { opening, polygon, at } = one
  const outline = (ink: Ink) => ringsOf(polygon).map((ring) => line(ink, onPaper(ring), true))
  if (at === 'unknown') return [{ kind: 'area', ink: 'incomplete', rings: ringsOf(polygon).map((ring) => onPaper(ring)), colour: WAITING }, ...outline('incomplete')]
  if (at !== 'open') {
    const ink = at === 'higher' ? 'above' : 'hidden'
    const { from, to, lean, wall } = one
    const { left, right } = facesOf(wall)
    const across = ({ at: [x, y], left: [nx, ny] }: Station): Point[] => [left, right].map((offset) => [x + nx * offset, y + ny * offset])
    const stations = stationsOf(wall.wall.path, from, to, lean)
    const frame = along(wall.wall.path, from, to, frameOf(project, opening, wall), lean)
    const ledge = at === 'lower' ? ledgeMarks(project, one, onPaper) : []
    if (wall.at !== 'cut') return [...outline(ink), line(ink, onPaper(frame)), ...ledge]
    // The wall is cut all along: the window is seen in it, in white where the wall is dark.
    const inside = [across(stations[0]!), across(stations.at(-1)!), frame]
    const on = (colour: string, points: readonly Point[]): Line => (isDark(colour) ? { ...line(ink, onPaper(points)), colour: FILL.light } : line(ink, onPaper(points)))
    if (tone) return [...inside.map((points) => on(tone, points)), ...ledge]
    const solid = wall.shape.layers.flatMap(({ layer, polygon }) => (layer.role === 'structure' ? [polygon] : []))
    return [
      ...inside.flatMap((points) => partsOf(points, solid, 'outside')).flatMap((points) => [...cleared(ink, onPaper(points)), line(ink, onPaper(points))]),
      ...inside.flatMap((points) => partsOf(points, solid, 'inside')).map((points) => on(structure, points)),
      ...ledge,
    ]
  }
  const marks = opening.kind === 'void' ? sides(one, onPaper, 'above')
    : opening.kind === 'door' ? doorMarks(project, one, onPaper, hasLeaves)
      : [...sides(one, onPaper, 'far-edge'), ...glazingMarks(project, one, onPaper)]
  return [...marks, ...ledgeMarks(project, one, onPaper), ...(isProposed(project, opening) ? outline('proposed') : [])]
}

/** White lines are clear on it. */
const isDark = (colour: string) => [1, 3, 5].reduce((sum, at) => sum + parseInt(colour.slice(at, at + 2), 16), 0) < 3 * 160

/** White strips along a line. */
const cleared = (ink: Ink, points: readonly Spot[]): Mark[] => points.slice(1).map(([x, y], i) => {
  const [ax, ay] = points[i]!
  const by = CLEARED / Math.hypot(x - ax, y - ay)
  const [sx, sy] = [(ay - y) * by, (x - ax) * by]
  return { kind: 'area', ink, rings: [[[ax + sx, ay + sy], [ax - sx, ay - sy], [x - sx, y - sy], [x + sx, y + sy]]], colour: FILL.light }
})

/** The two faces of the wall across the opening. */
function sides({ wall, from, to, lean }: PlanOpening, onPaper: ToPaper, ink: Ink): Mark[] {
  const { left, right } = facesOf(wall)
  return [left, right].map((offset) => line(ink, onPaper(along(wall.wall.path, from, to, offset, lean))))
}

const along = (path: Path, from: number, to: number, offset: number, lean?: Lean): Point[] =>
  stationsOf(path, from, to, lean).map(({ at, left }): Point => [at[0] + left[0] * offset, at[1] + left[1] * offset])

/** What comes out of the wall under an opening, seen from above. */
function ledgeMarks(project: Project, { opening, wall: { wall, shape: { offsets } }, from, to, lean }: PlanOpening, onPaper: ToPaper): Mark[] {
  const ledge = ledgeOf(project, opening, wall, { from, to, lean }, offsets, 0)?.beyond
  if (!ledge) return []
  const { outer } = ledge
  const half = outer.length / 2
  // The band begins with its right side and comes back along its left side: the one against the wall is that of the wall.
  const ring = opening.ledge!.side === 'left' ? [...outer.slice(half - 1), outer[0]!] : [outer.at(-1)!, ...outer.slice(0, half + 1)]
  return [line('far-edge', onPaper(ring))]
}

function glazingMarks(project: Project, one: PlanOpening, onPaper: ToPaper): Mark[] {
  const { opening, wall, from, to, lean } = one
  const { path } = wall.wall
  const middle = frameOf(project, opening, wall)
  const post = (start: number, end: number, ends?: Lean) => postMarks(path, start, end, middle, onPaper, ends)
  const free = clearOf(one, middle + FRAME.depth / 2, middle - FRAME.depth / 2)
  return [
    line('opening', onPaper(along(path, from, to, middle, lean))),
    ...[...uprightsOf(project, opening, one, free), ...cornersOf(path).filter((at) => at > from && at < to)].flatMap((at) => post(at - FRAME.width / 2, at + FRAME.width / 2)),
    ...post(from, free[0] + FRAME.width, [lean[0], 0]),
    ...post(free[1] - FRAME.width, to, [0, lean[1]]),
  ]
}

/** A part of a frame, cut. */
function postMarks(path: Path, from: number, to: number, middle: number, onPaper: ToPaper, lean?: Lean): Mark[] {
  const band = ribbon(path, from, to, middle + FRAME.depth / 2, middle - FRAME.depth / 2, lean)
  if (!band) return []
  const ring = onPaper(band.outer)
  return [{ kind: 'area', ink: 'opening', rings: [ring] }, line('opening', ring, true)]
}

/** How far along a path each of its corners is. */
export const cornersOf = (path: Path): number[] =>
  path.points.slice(1, -1).map((_, i) => pathLength({ points: path.points.slice(0, i + 2), bulges: path.bulges }))

/** Leaves open at a right angle, with the quarter turn that they need. What is beside them is fixed glass. */
function doorMarks(project: Project, one: PlanOpening, onPaper: ToPaper, hasLeaves: boolean): Mark[] {
  const { opening, wall, from, to, lean } = one
  const { leaf } = opening
  const { external, path } = wall.wall
  const middle = frameOf(project, opening, wall)
  const { left, right } = external ? { left: middle + FRAME.depth / 2, right: middle - FRAME.depth / 2 } : facesOf(wall)
  const isLeft = leaf?.side === 'left'
  const offset = isLeft ? left : right
  const free = external ? clearOf(one, left, right) : clearOf(one, offset)
  const uprights = uprightsOf(project, opening, one, free)
  const panels = spansBetween(free, uprights, 0)
  const panel = leafPanel(opening, panels)
  const post = (start: number, end: number, ends?: Lean) => postMarks(path, start, end, middle, onPaper, ends)
  // The frame of an inside door covers the thickness of its wall. An outside door stands in it like a window.
  const frame = [
    ...(external ? [...sides(one, onPaper, 'far-edge'), ...post(from, free[0] + DOOR.frame, [lean[0], 0]), ...post(free[1] - DOOR.frame, to, [0, lean[1]])] : []),
    ...panels.flatMap(([start, end], i) => (i === panel ? [] : [line('opening', onPaper(along(path, start, end, middle)))])),
    ...uprights.flatMap((at) => post(at - DOOR.frame / 2, at + DOOR.frame / 2)),
  ]
  if (!leaf || !hasLeaves) return frame
  const [start, end] = panels[panel]!
  const width = (end - start) / (leaf.double ? 2 : 1)
  const stations = stationsOf(path, start, end)
  const [first, last] = [stations[0]!, stations.at(-1)!]
  const hinges = leaf.double ? (['start', 'end'] as const) : [leaf.hinge]
  return [...frame, ...hinges.flatMap((hinge): Mark[] => {
    const { at, left: [nx, ny] } = hinge === 'start' ? first : last
    // Away from the wall, and along it towards the other jamb.
    const out: Point = isLeft ? [nx, ny] : [-nx, -ny]
    const across: Point = hinge === 'start' ? [ny, -nx] : [-ny, nx]
    const place = (u: number, v: number): Point =>
      [at[0] + nx * offset + across[0] * u + out[0] * v, at[1] + ny * offset + across[1] * u + out[1] * v]
    const [pivot, reach] = onPaper([place(0, 0), place(width, 0)]) as [Spot, Spot]
    const [closed, open] = [Math.atan2(across[1], across[0]), Math.atan2(out[1], out[0])].map((angle) => (angle * 180) / Math.PI) as [number, number]
    const turn = ((open - closed + 540) % 360) - 180
    return [
      line('opening', onPaper([place(0, 0), place(DOOR.leaf, 0), place(DOOR.leaf, width), place(0, width)]), true),
      { kind: 'arc', ink: 'far-edge', centre: pivot, radius: Math.hypot(reach[0] - pivot[0], reach[1] - pivot[1]), from: turn > 0 ? closed : closed + turn, to: turn > 0 ? closed + turn : closed },
    ]
  })]
}

/** Names of doors and windows, beside them on the side of the room that they open into. */
export function openingLabelAt({ wall, from, to }: PlanOpening): { at: Point; out: Point } {
  const { left } = facesOf(wall)
  const [middle] = stationsOf(wall.wall.path, (from + to) / 2, to)
  const { at, left: [nx, ny] } = middle!
  return { at: [at[0] + nx * left, at[1] + ny * left], out: [nx, ny] }
}
