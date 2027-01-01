import type { Point } from '../core/types'
import { contains } from '../plan/polygon'
import type { Footprint } from './footprint'
import { cross, dot, leftOf, minus, moved, SAME } from './net'
import { heightOn, sinOf, type Line } from './slopes'
import type { Rims } from './solid'
import type { Surface } from './types'

/** The loops around the limits between the layers when the eaves are cut at right angles to the slope: the deeper, the further inwards. */
type Loops = Point[][]

/** Whether neighbours on one straight front rise differently: their ends at right angles to the slope do not meet. */
export const hasUnevenFront = ({ loops, lines }: Footprint): boolean => loops.some((loop) => loop.some(({ side }, i) => {
  const [one, other] = [lines[loop.at(i - 1)!.side]!, lines[side]!]
  return one.front === other.front && shapeOf(one) !== shapeOf(other)
}))

const shapeOf = ({ form }: Line) => (!form || form.slope === null ? '' : JSON.stringify([form.slope, form.gable, form.upper]))

/** How far a side that is cut at right angles to its slope goes inwards for each metre of depth. */
export const paceOf = ({ form }: Line) => (form?.slope ? sinOf(form.slope) : 0)

/** Null when a side is so short that it disappears on the way. */
export function squareLoops({ points, loops, lines }: Footprint, depths: readonly number[]): Loops[] | null {
  const made = depths.map((depth) => loops.map((loop) => loop.map(({ point, side }, i) => corner(points[point]!, lines[loop.at(i - 1)!.side]!, lines[side]!, depth))))
  const isWhole = made.every((own) => own.every((loop, k) => loop.every((point, i) =>
    dot(minus(loop[(i + 1) % loop.length]!, point), lines[loops[k]![i]!.side]!.along) > SAME)))
  return isWhole ? made : null
}

/** Where two lines meet, after each of them has moved inwards by what its slope asks for. */
function corner(point: Point, one: Line, other: Line, depth: number): Point {
  const sine = cross(one.along, other.along)
  if (Math.abs(sine) < 1e-9) return moved(point, leftOf(one.along), depth * paceOf(one))
  const [a, b] = [one, other].map((line) => dot(line.at, leftOf(line.along)) + depth * paceOf(line)) as [number, number]
  return [(a * other.along[0] - b * one.along[0]) / sine, (a * other.along[1] - b * one.along[1]) / sine]
}

export const rimsBetween = (top: Loops, bottom: Loops): Rims[] => top.map((loop, i) => ({ top: loop, bottom: bottom[i]! }))

/** Whether no upright step of a surface reaches its edge. */
export const hasEvenCorners = (loops: Loops, surface: Surface): boolean => loops.flat().every((point) => {
  const heights = surface.filter(({ polygon }) => contains(polygon, point, SAME)).map((plane) => heightOn(plane, point))
  return Math.max(...heights) - Math.min(...heights) < 1e-5
})
