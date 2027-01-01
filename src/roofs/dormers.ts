import type { Point } from '../core/types'
import { area, signedArea } from '../plan/polygon'
import type { Volume } from '../shapes/types'
import { minus, moved } from './net'
import { linesOf } from './lines'
import { limitsOf, NO_SLOPE, rectangle, slopeFrame, type SlopeFrame } from './place'
import { kept, merged, polygonsOf, within } from './rings'
import { sheetsOf } from './sheet'
import { heightOn, tanOf, type Flat, type Slope } from './slopes'
import { between } from './solid'
import type { Answer, Dormer, DormerForm, RoofForm, RoofLine, Spot, Surface } from './types'
import { heightsAlong } from './under'

/** A dormer, and what the roof that carries it has to know. */
export interface Carried {
  dormer: Dormer
  /** Everything that it covers, in plan. */
  outline: Point[][]
  /** The planes of the slope on which it stands, for each limit between two layers. */
  slopes: Slope[]
  /** Its ceiling, where it is above a plane. */
  ceilingOver(plane: Flat): Surface
}

/** How far the roof of a dormer is drawn behind the place where it meets the slope, before it is cut there. */
const BEHIND = 1

export function makeDormer(form: RoofForm, own: DormerForm): Answer<Carried> {
  const refuse = (reason: string): Answer<never> => ({ ok: false, reason: `${own.name} ${reason}` })
  const frame = slopeFrame(form, own.side)
  if (!frame) return refuse(NO_SLOPE)
  const { inwards: start, run } = frame.climb(own.up)
  const { plane: slope, tan } = frame.slopes(0)[run]!
  const [left, right] = [own.position, own.position + own.width]
  if (own.front !== null && own.sides === null && own.front >= slope.slope) return refuse('doit avoir une pente plus faible que celle du toit qui la porte')
  if (own.width <= 2 * own.walls) return refuse('a des murs qui occupent toute sa largeur')

  const gained = own.sides === null ? 0 : (own.width / 2) * tanOf(own.sides)
  const end = start + (own.height + gained) / (tan - (own.sides === null && own.front !== null ? tanOf(own.front) : 0)) + own.overhang + BEHIND
  const top = heightOn(slope, frame.at(0, start)) + own.height
  const roof = roofOver(form, own, rectangle(frame, [left, right], [start, end]), top)
  const depths = depthsOf(form)
  const made = sheetsOf(roof, depths)
  if (!made.ok) return made
  const { surfaces: sheets, print } = made.made
  const ceiling = sheets.at(-1)!

  const inside = rectangle(frame, [left + own.walls, right - own.walls], [start + own.walls, end])
  const ceilingOver = (plane: Flat) => aboveIn(ceiling, plane, [inside])
  const cheeks = [[left, left + own.walls], [right - own.walls, right]] as const
  const foot = rectangle(frame, [left, right], [start, start + own.walls])
  const front = wallOn(ceiling, slope, foot)
  const sides = cheeks.map((along) => wallOn(ceiling, slope, rectangle(frame, along, [start + own.walls, end])))
  const isWhole = Math.abs(polygonsOf(joinedOf(front.top)).reduce((rest, polygon) => rest - area(polygon), signedArea(foot))) < 1e-6
  if (!isWhole || sides.some(({ top: head }) => head.length === 0)) return refuse("est trop basse pour l'épaisseur de son toit")

  const visible = aboveIn(sheets[0]!, slope, print.loops.map((loop) => loop.map(({ point }) => print.points[point]!)))
  return {
    ok: true, made: {
      outline: joinedOf(aboveIn(sheets[0]!, slope, [rectangle(frame, [left, right], [start, end])])),
      slopes: depths.map((depth) => frame.slopes(depth)[run]!),
      ceilingOver,
      dormer: {
        id: own.id,
        layers: depths.slice(1).map((_, i) => layerOn(sheets[i]!, sheets[i + 1]!, slope)),
        front: between(front.top, front.bottom), cheeks: between(sides.flatMap(({ top: head }) => head), sides.flatMap(({ bottom }) => bottom)),
        lines: linesOf(visible).map((line) => onSlope(line, slope)),
        face: faceOf(frame, [left, right], start, slope, ceiling),
      },
    },
  }
}

/** The depth of each limit between two layers, measured at right angles to the slope, from the top to the underside. */
export const depthsOf = ({ layers }: RoofForm): number[] => layers.reduce((depths, layer) => [...depths, depths.at(-1)! + layer], [0])

function roofOver(form: RoofForm, { front, sides, overhang }: DormerForm, points: Point[], top: number): RoofForm {
  const side = (slope: number | null) => ({ slope, overhang, gable: 0, upper: null })
  return {
    rings: [{ points, sides: [0, 1, 2, 3] }], top, layers: form.layers, flatAbove: null, eaves: 'plumb', windows: [], dormers: [],
    sides: new Map([[0, side(front)], [1, side(sides)], [3, side(sides)]]),
  }
}

/** On which side of a line one plane is above another. When they do not meet, whether it is above everywhere. */
function limit(plane: Flat, other: Flat): { at: Point; inwards: Point } | boolean {
  const gain = minus(plane.rise, other.rise)
  const steepness = Math.hypot(...gain)
  if (steepness < 1e-9) return plane.level > other.level
  const inwards: Point = [gain[0] / steepness, gain[1] / steepness]
  return { at: moved([0, 0], inwards, (other.level - plane.level) / steepness), inwards }
}

/** The part of a surface that is above a plane, inside some loops when there are any. Its planes are convex. */
function aboveIn(surface: Surface, other: Flat, loops?: readonly Point[][]): Surface {
  return surface.flatMap((plane) => {
    const side = limit(plane, other)
    if (side === false) return []
    const shape = loops ? inside(loops, plane) : [plane.polygon.outer]
    return polygonsOf(side === true ? shape : kept(shape, side.at, side.inwards)).map((polygon) => ({ ...plane, polygon }))
  })
}

/** The part of a surface that is under a plane. */
export function belowIn(surface: Surface, other: Flat): Surface {
  return surface.flatMap((plane) => {
    const side = limit(other, plane)
    if (side === false) return []
    return polygonsOf(side === true ? [plane.polygon.outer] : kept([plane.polygon.outer], side.at, side.inwards)).map((polygon) => ({ ...plane, polygon }))
  })
}

const inside = (loops: readonly Point[][], { polygon }: Surface[number]) => within(loops, limitsOf(polygon.outer))

/** What a surface covers in plan. */
export const joinedOf = (surface: Surface) => merged(surface.map(({ polygon }) => [polygon.outer]))

/** What stands on a slope inside a rectangle, up to the ceiling of the dormer. */
function wallOn(ceiling: Surface, slope: Flat, shape: Point[]): { top: Surface; bottom: Surface } {
  const top = aboveIn(ceiling, slope, [shape])
  return { top, bottom: polygonsOf(joinedOf(top)).map((polygon) => ({ ...slope, polygon })) }
}

/** One layer of the roof of a dormer, down to the slope on which it ends. */
function layerOn(top: Surface, bottom: Surface, slope: Flat): Volume {
  const above = aboveIn(top, slope)
  const over = joinedOf(above)
  const under = aboveIn(bottom, slope, over)
  const rest = belowAll(bottom, slope, over)
  return between(above, [...under, ...polygonsOf(merged(rest)).map((polygon) => ({ ...slope, polygon }))])
}

const belowAll = (surface: Surface, slope: Flat, loops: readonly Point[][]): Point[][][] => surface.map((plane) => {
  const side = limit(slope, plane)
  const shape = inside(loops, plane)
  return side === true ? shape : side === false ? [] : kept(shape, side.at, side.inwards)
})

/** Where the roof of a dormer ends on the slope, there is a valley. */
const onSlope = (line: RoofLine, slope: Flat): RoofLine =>
  [line.from, line.to].every(([x, y, z]) => Math.abs(heightOn(slope, [x, y]) - z) < 1e-5) ? { ...line, kind: 'valley' } : line

function faceOf(frame: SlopeFrame, [left, right]: readonly [number, number], start: number, slope: Flat, ceiling: Surface): Spot[] {
  const [a, b] = [frame.at(left, start), frame.at(right, start)]
  const spot = (point: Point, height: number): Spot => [...point, height]
  const head = heightsAlong(ceiling, a, b)
  const at = (place: number): Point => moved(a, minus(b, a), place / (right - left))
  return [spot(a, heightOn(slope, a)), spot(b, heightOn(slope, b)), ...[...head.map(({ to, high }) => spot(at(to), high)).reverse(), spot(a, head[0]!.low)]]
}
