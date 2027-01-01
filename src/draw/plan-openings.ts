import type { LayerRole, Opening, Path, Point, Project } from '../core/types'
import { find, resolve } from '../core/values'
import { pathLength, type Polygon } from '../plan'
import { DOOR, FRAME } from '../shapes/display'
import { ribbon, stationsOf, type Station } from '../shapes/ribbon'
import { line } from './paper'
import { FILL } from './cut-marks'
import type { PlanWall } from './plan-walls'
import { isProposed } from './project'
import { ringsOf } from './region'
import type { Ink, Mark, Spot } from './types'

/** The place of an opening that cannot be drawn yet. */
const WAITING = '#fbe6d8'
/** Half the width of the white strip under the dashes of a high or a low window, in millimetres of paper. */
const CLEARED = 0.45

export interface PlanOpening {
  opening: Opening
  wall: PlanWall
  /** Through the whole wall. */
  polygon: Polygon
  from: number
  to: number
  /** `open`: the cut passes between its sill and its head. */
  at: 'open' | 'higher' | 'lower' | 'unknown'
}

type ToPaper = (points: readonly Point[]) => Spot[]

/** The openings of the walls that are cut. */
export function openingsOf(project: Project, walls: readonly PlanWall[], cut: number): PlanOpening[] {
  return walls.filter(({ at }) => at !== 'below').flatMap((wall) => {
    const at = (sill: number, head: number): PlanOpening['at'] =>
      wall.base === undefined ? 'unknown' : wall.base + sill > cut ? 'higher' : wall.base + head < cut ? 'lower' : 'open'
    const known = wall.shape.openings.map((one) => ({ ...one, at: at(one.sill, one.head) }))
    const unknown = wall.shape.incomplete.map((one) => ({ ...one, at: 'unknown' as const }))
    return [...known, ...unknown].flatMap(({ id, polygon, from, to, at }): PlanOpening[] => {
      const opening = find(project.elements, id)
      return opening?.type === 'opening' ? [{ opening, wall, polygon, from, to, at }] : []
    })
  })
}

/** The layers of a wall, between two offsets to the left of its path. */
function bandsOf(project: Project, wall: PlanWall): { role: LayerRole; left: number; right: number }[] {
  let at = facesOf(wall).left
  return wall.shape.layers.map(({ layer }) => {
    const left = at
    at -= resolve(project, layer.thickness) ?? 0
    return { role: layer.role, left, right: at }
  })
}

/** Where the frame stands in the thickness of a wall, as in 3D: in front of the insulation and the cavity, or in the middle. */
function frameOf(project: Project, wall: PlanWall): number {
  const hidden = bandsOf(project, wall).filter(({ role }) => role === 'insulation' || role === 'cavity')
  const { left, right } = hidden.length > 0 ? { left: hidden[0]!.left, right: hidden.at(-1)!.right } : facesOf(wall)
  return (left + right) / 2
}

/** Offsets of the two faces of a wall, to the left of its path. */
export function facesOf({ wall, shape: { thickness } }: Pick<PlanWall, 'wall' | 'shape'>): { left: number; right: number } {
  const left = wall.line === 'left' ? 0 : wall.line === 'right' ? thickness : thickness / 2
  return { left, right: left - thickness }
}

interface Shown {
  /** The leaves of the doors, with the place that they need. */
  hasLeaves?: boolean
  /** The colour of the walls, when they are drawn in one tone. */
  tone?: string | undefined
}

/** An opening in its wall. */
export function openingMarks(project: Project, one: PlanOpening, onPaper: ToPaper, { hasLeaves = true, tone }: Shown = {}): Mark[] {
  const { opening, polygon, at } = one
  const outline = (ink: Ink) => ringsOf(polygon).map((ring) => line(ink, onPaper(ring), true))
  if (at === 'unknown') return [{ kind: 'area', ink: 'incomplete', rings: ringsOf(polygon).map((ring) => onPaper(ring)), colour: WAITING }, ...outline('incomplete')]
  if (at !== 'open') {
    const ink = at === 'higher' ? 'above' : 'hidden'
    const { from, to, wall } = one
    const { left, right } = facesOf(wall)
    const across = ({ at: [x, y], left: [nx, ny] }: Station): Point[] => [left, right].map((offset) => [x + nx * offset, y + ny * offset])
    const stations = stationsOf(wall.wall.path, from, to)
    // The wall is cut all along: its fill stops on both sides of each dash, so that the window is seen in it.
    const inside = [across(stations[0]!), across(stations.at(-1)!), along(wall.wall.path, from, to, frameOf(project, wall))].map(onPaper)
    if (tone && wall.at === 'cut') return inside.map((points) => (isDark(tone) ? { ...line(ink, points), colour: FILL.light } : line(ink, points)))
    return [...(wall.at === 'cut' ? inside.flatMap((points) => cleared(ink, points)) : []), ...outline(ink), line(ink, inside[2]!)]
  }
  const marks = opening.kind === 'void' ? sides(one, onPaper, 'above')
    : opening.kind === 'door' ? doorMarks(one, frameOf(project, one.wall), onPaper, hasLeaves)
      : [...sides(one, onPaper, 'far-edge'), ...glazingMarks(one, frameOf(project, one.wall), onPaper)]
  return isProposed(project, opening) ? [...marks, ...outline('incomplete')] : marks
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
function sides({ wall, from, to }: PlanOpening, onPaper: ToPaper, ink: Ink): Mark[] {
  const { left, right } = facesOf(wall)
  return [left, right].map((offset) => line(ink, onPaper(along(wall.wall.path, from, to, offset))))
}

const along = (path: Path, from: number, to: number, offset: number): Point[] =>
  stationsOf(path, from, to).map(({ at, left }): Point => [at[0] + left[0] * offset, at[1] + left[1] * offset])

function glazingMarks({ opening, wall: { wall: { path } }, from, to }: PlanOpening, middle: number, onPaper: ToPaper): Mark[] {
  const post = (start: number, end: number) => postMarks(path, start, end, middle, onPaper)
  const panels = opening.panels ?? 1
  const between = Array.from({ length: panels - 1 }, (_, i) => from + ((to - from) * (i + 1)) / panels)
  return [
    line('opening', onPaper(along(path, from, to, middle))),
    ...[...between, ...cornersOf(path).filter((at) => at > from && at < to)].flatMap((at) => post(at - FRAME.width / 2, at + FRAME.width / 2)),
    ...post(from, from + FRAME.width),
    ...post(to - FRAME.width, to),
  ]
}

/** A part of a frame, cut. */
function postMarks(path: Path, from: number, to: number, middle: number, onPaper: ToPaper): Mark[] {
  const band = ribbon(path, from, to, middle + FRAME.depth / 2, middle - FRAME.depth / 2)
  if (!band) return []
  const ring = onPaper(band.outer)
  return [{ kind: 'area', ink: 'opening', rings: [ring] }, line('opening', ring, true)]
}

/** How far along a path each of its corners is. */
export const cornersOf = (path: Path): number[] =>
  path.points.slice(1, -1).map((_, i) => pathLength({ points: path.points.slice(0, i + 2), bulges: path.bulges }))

/** Leaves open at a right angle, with the quarter turn that they need. */
function doorMarks(one: PlanOpening, middle: number, onPaper: ToPaper, hasLeaves: boolean): Mark[] {
  const { opening: { leaf }, wall, from, to } = one
  const { external, path } = wall.wall
  // The frame of an inside door covers the thickness of its wall. An outside door stands in it like a window.
  const frame = external
    ? [...sides(one, onPaper, 'far-edge'), ...[[from, from + DOOR.frame], [to - DOOR.frame, to]].flatMap(([start, end]) => postMarks(path, start!, end!, middle, onPaper))]
    : []
  if (!leaf || !hasLeaves) return frame
  const { left, right } = external ? { left: middle + FRAME.depth / 2, right: middle - FRAME.depth / 2 } : facesOf(wall)
  const isLeft = leaf.side === 'left'
  const width = (to - from) / (leaf.double ? 2 : 1)
  const stations = stationsOf(path, from, to)
  const [first, last] = [stations[0]!, stations.at(-1)!]
  const hinges = leaf.double ? (['start', 'end'] as const) : [leaf.hinge]
  return [...frame, ...hinges.flatMap((hinge): Mark[] => {
    const { at, left: [nx, ny] } = hinge === 'start' ? first : last
    const offset = isLeft ? left : right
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
