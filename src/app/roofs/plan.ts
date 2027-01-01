import { flatten } from '../../core/path'
import type { Id, Point, Project, Roof } from '../../core/types'
import { resolve } from '../../core/values'
import { from as going, gap, nearest, nearestOn } from '../../edit/plane'
import { outlineOf } from '../../edit/roof-openings'
import { sidesOf } from '../../edit/roofs'
import { contains, signedArea, type Polygon } from '../../plan/polygon'
import { unknownSides, type RoofNow } from './built'
import type { Part } from './work'

/** The size of the plan in its own units, which are pixels of the panel, and the room left around the roof for the numbers. */
export const PLAN = { width: 340, height: 260, edge: 40 }
/** From a side to the middle of its number, and how far from either a hand still touches it. */
const NUMBER = 21
const REACH = 24
/** From a side to its slope, written inside. */
const INSIDE = 20
/** Where else along a side its number and its slope can stand, as parts of its length, and how far they stay from what is there already. */
const PLACES = [0.5, 0.35, 0.65, 0.22, 0.78]
const APART = { number: 30, slope: 18, text: 44 }
/** In square metres. */
const SEEN = 1e-3
/** A roof is drawn no larger than this, in units for a metre. */
const LARGEST = 60

export interface PlanSide {
  index: number
  points: Point[]
  /** Where its number stands, outside. */
  number: Point
  isSloped: boolean
  /** In degrees. Null for a gable, or while it is unknown. */
  slope: number | null
  /** Where its slope is written, and the way down. */
  text: Point
  down: Point
  isWaiting: boolean
}

export interface RoofPlan {
  /** Units for a metre. */
  scale: number
  sides: PlanSide[]
  /** Ridges, hips, valleys and breaks, then the edges that go past the outline. */
  lines: Array<readonly [Point, Point]>
  edges: Array<readonly [Point, Point]>
  planes: Array<{ side: number; polygon: Polygon }>
  /** `isOut`: the roof cannot have it there. */
  openings: Array<{ id: Id; ring: Point[]; isOut: boolean }>
}

/** A roof from above, y downwards, with its sides numbered as everywhere else. */
export function planOf(project: Project, roof: Roof, now: RoofNow): RoofPlan {
  const built = now.is === 'built' ? now.made : null
  const outline = [roof.outline, ...roof.holes].flatMap((path) => flatten(path, true))
  const all = [...outline, ...(built?.lines.flatMap(({ from, to }): Point[] => [[from[0], from[1]], [to[0], to[1]]]) ?? [])]
  const [left, right, low, high] = [0, 1].flatMap((axis) => {
    const values = all.map((point) => point[axis]!)
    return [Math.min(...values), Math.max(...values)]
  }) as [number, number, number, number]
  const { width, height, edge } = PLAN
  const scale = Math.min((width - 2 * edge) / (right - left), (height - 2 * edge) / (high - low), LARGEST)
  const at = ([x, y]: readonly number[]): Point => [width / 2 + (x! - (left + right) / 2) * scale, height / 2 - (y! - (low + high) / 2) * scale]
  const seg = (kinds: readonly string[]) => (built?.lines ?? []).filter(({ kind }) => kinds.includes(kind)).map(({ from, to }) => [at(from), at(to)] as const)

  const waiting = unknownSides(project, roof)
  const paths = [roof.outline, ...roof.holes]
  const pieces = paths.flatMap((path) => path.points.map((from, i) =>
    flatten({ points: [from, path.points[(i + 1) % path.points.length]!], bulges: { 0: path.bulges?.[i] ?? 0 } }, false).map(at)))
  const there = new Set([...(built?.windows ?? []), ...(built?.dormers ?? [])].map(({ id }) => id))
  const openings = (roof.openings ?? []).flatMap((opening) => {
    const ring = (built && outlineOf(project, roof, opening)) ?? []
    // A dormer that is higher than its roof goes nowhere into it.
    if (Math.abs(signedArea(ring)) < SEEN) return []
    return [{ id: opening.id, ring: ring.map(at), isOut: !there.has(opening.id) }]
  })
  const [numbers, texts]: [Point[], Point[]] = [[], []]
  return {
    scale,
    sides: sidesOf(roof).map(({ index, inwards }) => {
      const points = pieces[index]!
      const out: Point = [-inwards[0], inwards[1]]
      const param = roof.slopes[index]
      // A curve has its middle only: elsewhere, its way down is another one.
      const places = points.length === 2 ? PLACES.map((share) => between(points[0]!, points[1]!, share)) : [middleOf(points)]
      const past = NUMBER + (roof.sides?.[index]?.overhang && built ? overhangOf(project, roof, index) * scale : 0)
      const [outside, inside] = [places.map((place) => going(place, out, past)), places.map((place) => going(place, out, -INSIDE))]
      const number = outside.find((place) => numbers.every((other) => gap(other, place) >= APART.number)) ?? outside[0]!
      numbers.push(number)
      const text = inside.find((place) => texts.every((other) => gap(other, place) >= APART.text) && !openings.some(({ ring }) => contains({ outer: ring, holes: [] }, place, APART.slope))) ?? inside[0]!
      if (param) texts.push(text)
      return { index, points, number, isSloped: param !== undefined, slope: (param && resolve(project, param)) ?? null, text, down: out, isWaiting: waiting.has(index) }
    }),
    lines: seg(['ridge', 'hip', 'valley', 'break', 'step']),
    edges: seg(['eaves', 'verge']),
    planes: (built?.surfaces[0] ?? []).flatMap(({ sides: [side], polygon }) => (side === undefined ? [] : [{ side, polygon: { outer: polygon.outer.map(at), holes: polygon.holes.map((hole) => hole.map(at)) } }])),
    openings,
  }
}

const between = (a: Point, b: Point, share: number): Point => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]
const middleOf = (points: readonly Point[]): Point => between(points[Math.floor((points.length - 1) / 2)]!, points[Math.ceil((points.length - 1) / 2)]!, 0.5)

const overhangOf = (project: Project, roof: Roof, side: number): number => resolve(project, roof.sides![side]!.overhang!) ?? 0

/** What a hand touches: an opening, a side or its number, or the slope that rises from it. Beside the roof, the whole of it. */
export function touched({ sides, planes, openings }: RoofPlan, hand: Point): Part {
  const opening = openings.findLast(({ ring }) => contains({ outer: ring, holes: [] }, hand, REACH / 3))
  const side = nearest(sides, REACH, ({ points, number }) =>
    Math.min(Math.hypot(hand[0] - number[0], hand[1] - number[1]), ...points.slice(1).map((to, i) => nearestOn(hand, points[i]!, to).gap)))
  const isOnLine = side !== undefined && !opening
  return opening?.id ?? (isOnLine ? side.index : planes.find(({ polygon }) => contains(polygon, hand))?.side ?? null)
}
