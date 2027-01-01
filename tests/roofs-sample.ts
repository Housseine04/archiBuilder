import type { Point } from '../src/core'
import { area } from '../src/plan/polygon'
import { buildRoof } from '../src/roofs/build'
import type { BuiltRoof, LineKind, RoofForm, RoofLine, SideForm } from '../src/roofs/types'

/** Invented roofs, whose edge is 3.00 m high. */
export const TOP = 3

export const RECTANGLE: Point[] = [[0, 0], [10, 0], [10, 6], [0, 6]]

type Side = number | null | Partial<SideForm>

/** `sides` goes round like the points, the holes after the outline: an angle, null for a gable, or more. */
export function form(points: Point[], sides: Side[], own: Partial<RoofForm> & { holes?: Point[][] } = {}): RoofForm {
  const { holes = [], ...rest } = own
  let first = 0
  const rings = [points, ...holes].map((ring) => {
    first += ring.length
    return { points: ring, sides: ring.map((_, i) => first - ring.length + i) }
  })
  return {
    rings, top: TOP, flatAbove: null, eaves: 'plumb', layers: [], windows: [], dormers: [], ...rest,
    sides: new Map(sides.map((side, i) => [i, { slope: null, overhang: 0, gable: 0, upper: null, ...(side !== null && typeof side === 'object' ? side : { slope: side }) }])),
  }
}

export function build(...own: Parameters<typeof form>): BuiltRoof {
  const answer = buildRoof(form(...own))
  if (!answer.ok) throw new Error(answer.reason)
  return answer.made
}

export const length = ({ from, to }: RoofLine) => Math.hypot(...to.map((value, axis) => value - from[axis]!))

/** The lengths of the lines of one kind, from the longest to the shortest, in millimetres. */
export const lengths = ({ lines }: Pick<BuiltRoof, 'lines'>, kind: LineKind) =>
  lines.filter((line) => line.kind === kind).map((line) => Math.round(length(line) * 1000) / 1000).sort((a, b) => b - a)

/** The heights between which the lines of one kind are. */
export const heights = ({ lines }: Pick<BuiltRoof, 'lines'>, kind: LineKind) => {
  const all = lines.filter((line) => line.kind === kind).flatMap(({ from, to }) => [from[2], to[2]])
  return [Math.min(...all), Math.max(...all)].map((value) => Math.round(value * 1000) / 1000)
}

/** What a surface covers in plan, in square metres, by side: "flat" for its flat part. */
export function areas(surface: BuiltRoof['surfaces'][number]): Record<string, number> {
  const all: Record<string, number> = {}
  for (const { side, run, polygon } of surface) {
    const name = side === null ? 'flat' : run === 0 ? String(side) : `${side}'`
    all[name] = Math.round(((all[name] ?? 0) + area(polygon)) * 1000) / 1000
  }
  return all
}
