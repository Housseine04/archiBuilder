import type { Point } from '../core/types'
import type { Body, Piece } from './body'

/** Sums of decimal metres are not exact. */
const NEAR = 1e-6

/** Where a face of a wall begins and ends, in metres along the path of the wall: at the corners that one sees. */
export interface Stretch {
  from: number
  to: number
}

/** What lies between the corners of both faces: beyond it, the wall is in the thickness of another one. */
export const clearOf = ({ left, right }: { left: Stretch; right: Stretch }): Stretch => ({ from: Math.max(left.from, right.from), to: Math.min(left.to, right.to) })

/** The two faces of a wall, joined to the other walls. A curved end counts as it is drawn. */
export function facesOf({ strips, offsets }: Body, pieces: readonly Piece[]): { left: Stretch; right: Stretch } {
  const last = strips.length - 1
  const before = strips.slice(0, last).reduce((total, { length }) => total + length, 0)
  /** The distances along one strip of the corners of the wall on one of its faces. */
  const along = (index: number, offset: number): number[] => {
    const strip = strips[index]!
    const { at, normal } = strip.stations[0]!
    const corners = strip.straight ? pieces.find((piece) => piece.strip === strip)?.polygon.outer ?? [] : []
    const places = corners.map(([x, y]): Point => [(x - at[0]) * normal[1] - (y - at[1]) * normal[0], (x - at[0]) * normal[0] + (y - at[1]) * normal[1]])
    return places.flatMap(([distance, aside]) => (Math.abs(aside - offset) < NEAR ? [distance] : []))
  }
  const stretch = (offset: number): Stretch => {
    const [starts, ends] = [along(0, offset), along(last, offset)]
    return { from: starts.length > 0 ? Math.min(...starts) : 0, to: before + (ends.length > 0 ? Math.max(...ends) : strips[last]!.length) }
  }
  return { left: stretch(offsets[0]!), right: stretch(offsets.at(-1)!) }
}
