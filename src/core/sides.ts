import { segmentsOf } from './geometry'
import type { Path, Point } from './types'
import { cleaned, dot, gap, meet, minus, plus, times } from './vectors'

/** One side of a path, from one of its points to the next. */
export interface Side {
  index: number
  from: Point
  to: Point
  /** Of length 1. That of the chord for a curve. */
  direction: Point
  length: number
  isCurved: boolean
}

/** A side and a direction this close to square to each other are so: 2 mm aside for 1 m. */
const SQUARE = 2e-3

export const sidesOf = (path: Path, closed: boolean): Side[] => segmentsOf(path, closed).map(({ from, to, bulge }, index) => {
  const length = gap(from, to)
  return { index, from, to, direction: times(minus(to, from), 1 / length), length, isCurved: bulge !== 0 }
})

/** The straight sides that lie across a direction, the longest first. */
export const sidesAcross = (sides: readonly Side[], direction: Point): Side[] =>
  sides.filter((side) => !side.isCurved && Math.abs(dot(side.direction, direction)) < SQUARE).sort((a, b) => b.length - a.length)

/** Where the corner between two sides comes when they go aside, each one parallel to itself. */
export function cornerOf(at: Point, before: Side, after: Side, pushOf: (side: Side) => Point | undefined): Point {
  const [a, b] = [pushOf(before), pushOf(after)]
  if (!a && !b) return at
  const [p, q] = [plus(before.from, a ?? [0, 0]), plus(after.from, b ?? [0, 0])]
  return cleaned(meet(p, before.direction, q, after.direction) ?? plus(at, (a ?? b)!))
}

/** A path, some sides of which go aside. Its other sides become longer or shorter. */
export function pushed(path: Path, closed: boolean, pushes: ReadonlyMap<number, Point>): Path {
  const sides = sidesOf(path, closed)
  const pushOf = (side: Side) => pushes.get(side.index)
  return {
    ...path,
    points: path.points.map((at, i) => {
      const [before, after] = [sides[i - 1] ?? (closed ? sides.at(-1) : undefined), sides[i]]
      if (before && after) return cornerOf(at, before, after, pushOf)
      const push = pushOf((before ?? after)!)
      return push ? cleaned(plus(at, push)) : at
    }),
  }
}
