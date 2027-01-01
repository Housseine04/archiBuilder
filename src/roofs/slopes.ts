import type { Point } from '../core/types'
import { dot, leftOf } from './net'
import type { Plane, RoofForm, SideForm } from './types'

/** A plane without its edges. */
export type Flat = Omit<Plane, 'polygon'>

/** A side of the outline, and between which distances it is along its line. */
export interface Drawn {
  side: number
  from: number
  to: number
}

/** A straight line of the edge of a roof. */
export interface Line {
  at: Point
  /** Length 1, with the roof on the left. */
  along: Point
  /** The sides of the outline that it holds. None for an upright step between two of them. */
  drawn: readonly Drawn[]
  form: SideForm | null
  /** Names the straight front to which it belongs. None for a step. */
  front: number | null
  /** How far it is inwards of the outline: negative with an overhang. */
  inwards: number
}

/** The plane of one slope, as a height at the outline and a height gained for each metre inwards. */
export interface Slope {
  plane: Flat
  tan: number
  atOutline: number
  /** How far inwards of the outline it starts: it takes over from the one before. */
  from: number
}

const radians = (degrees: number) => (degrees * Math.PI) / 180
export const sinOf = (degrees: number) => Math.sin(radians(degrees))
export const cosOf = (degrees: number) => Math.cos(radians(degrees))
export const tanOf = (degrees: number) => Math.tan(radians(degrees))

/** The height of a plane above or below a point, wherever its edges are. */
export const heightOn = ({ rise, level }: Pick<Plane, 'rise' | 'level'>, point: Point) => dot(rise, point) + level

/** The slopes of a side, from the lowest to the highest, at a depth under the top that is measured at right angles to each of them. */
export function slopesOf(form: RoofForm, { at, along, drawn, form: own, inwards }: Line, depth: number): Slope[] {
  if (!own || own.slope === null) return []
  const normal = leftOf(along)
  const sides = drawn.map(({ side }) => side)
  const slope = (degrees: number, run: 0 | 1, from: number, height: number): Slope => {
    const tan = tanOf(degrees)
    const atOutline = height - tan * from - depth / cosOf(degrees)
    const level = atOutline + tan * (inwards - dot(at, normal))
    return { plane: { sides, run, slope: degrees, rise: [normal[0] * tan, normal[1] * tan], level }, tan, atOutline, from: -Infinity }
  }
  const start = form.top + own.gable
  const first = slope(own.slope, 0, 0, start)
  if (!own.upper || own.upper.slope === own.slope) return [first]
  const second = slope(own.upper.slope, 1, own.upper.from / first.tan, start + own.upper.from)
  return [first, { ...second, from: (second.atOutline - first.atOutline) / (first.tan - second.tan) }]
}
