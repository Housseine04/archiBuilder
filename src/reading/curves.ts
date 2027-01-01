import { flatten } from '../core/path'
import type { Path, Point } from '../core/types'
import { cross, dot, minus } from '../edit/plane'
import type { Drawn, Place } from './types'

/** How finely a curve is kept: half a millimetre on a wall of ten metres. */
const FINE = 1e4

/** The curves of a line, once its points are laid out in metres. */
export function bulgesOf({ arcs = {} }: Pick<Drawn, 'arcs'>, points: readonly Point[], { measured }: Pick<Place, 'measured'>): Pick<Path, 'bulges'> {
  const bulges = Object.fromEntries(Object.entries(arcs).flatMap(([i, through]) => {
    const bulge = bulgeThrough(points[Number(i)]!, points[(Number(i) + 1) % points.length]!, measured(through))
    return bulge === 0 ? [] : [[i, bulge]]
  }))
  return Object.keys(bulges).length > 0 ? { bulges } : {}
}

/** The curve that goes through three points, as a path keeps it. Two ends and a third point see each other under half of what the arc does not turn. */
function bulgeThrough(from: Point, to: Point, through: Point): number {
  const [a, b] = [minus(from, through), minus(to, through)]
  const turn = cross(a, b)
  return turn === 0 ? 0 : Math.round(((Math.hypot(...a) * Math.hypot(...b) + dot(a, b)) / turn) * FINE) / FINE
}

/** A line of a sheet with its curves, in pixels, for the screens. */
export const drawnLine = ({ points, arcs }: Drawn, isClosed = false): Point[] => {
  const bulges = bulgesOf({ arcs }, points, { measured: (at) => at })
  return bulges.bulges ? flatten({ points, ...bulges }, isClosed, 0.5) : isClosed ? [...points, points[0]!] : [...points]
}

/** The same side, read from its other end. */
export const turnedRound = (arcs: Drawn['arcs'], count: number): NonNullable<Drawn['arcs']> =>
  Object.fromEntries(Object.entries(arcs ?? {}).map(([i, through]) => [count - 2 - Number(i), through]))

/** A path as straight sides, short ones along its curves. */
export const straightOf = ({ points, bulges }: Path): readonly Point[] => (bulges ? flatten({ points, bulges }, false) : points)
