import { flatten } from '../core/path'
import type { Path, Point } from '../core/types'
import { cross, dot, minus } from '../edit/plane'
import { contains } from '../plan/polygon'
import type { Drawn, Of, Place, Thing } from './types'

/** How finely a curve is kept: half a millimetre on a wall of ten metres. */
const FINE = 1e4
/** How far the straight sides of a curve on the screen are from it. */
const HALF_PIXEL = 0.5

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
  const line = flatten({ points, ...bulgesOf({ arcs }, points, { measured: (at) => at }) }, isClosed, HALF_PIXEL)
  return isClosed ? [...line, line[0]!] : line
}

/** The floor that a hole is drawn in. */
export const slabAround = (things: readonly Thing[], { at }: Thing): Of<'slab'> | undefined =>
  things.find((thing): thing is Of<'slab'> => thing.kind === 'slab' && contains({ outer: drawnLine(thing), holes: [] }, at))

/** The same side, read from its other end. */
export const turnedRound = (arcs: Drawn['arcs'], count: number): NonNullable<Drawn['arcs']> =>
  Object.fromEntries(Object.entries(arcs ?? {}).map(([i, through]) => [count - 2 - Number(i), through]))

/** A path as straight sides, short ones along its curves. */
export const straightOf = ({ points, bulges }: Path): readonly Point[] => (bulges ? flatten({ points, bulges }, false) : points)
