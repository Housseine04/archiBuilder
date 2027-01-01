import type { Id, Point } from '../core/types'
import { line } from './paper'
import { PENS } from './pens'
import type { Sign } from './presentation'
import { inkOf, ownerOf, type Sight } from './sight'
import type { Ink, Mark } from './types'

/** What is seen in a view, in metres, without the volumes that it was found with: it is kept as long as the building is the same. */
export interface Seen {
  lines: { from: Point; to: Point; ink: Ink; shape: Id }[]
  /** Edges of clear glass. */
  clear: { from: Point; to: Point }[]
  /** Parts without volume. */
  waiting: [Point, Point][]
  shown: Set<Id>
}

export const seenOf = ({ strokes, clear, shown }: Sight, waiting: [Point, Point][]): Seen => ({
  lines: strokes.flatMap((stroke) => {
    const owner = ownerOf(stroke)
    return owner ? [{ from: stroke.from, to: stroke.to, ink: inkOf(stroke, owner), shape: owner.shape }] : []
  }),
  clear: clear.map(({ from, to }) => ({ from, to })),
  waiting, shown,
})

/** The lines of a view on paper. What is only proposed keeps its lines, in another colour. */
export function seenMarks({ lines, clear, waiting }: Seen, signOf: (id: Id) => Sign, mm: number): Mark[] {
  const drawn = (ink: Ink, from: Point, to: Point) => line(ink, [[from[0] * mm, from[1] * mm], [to[0] * mm, to[1] * mm]])
  return [
    ...lines.map(({ from, to, ink, shape }) => {
      const sign = signOf(shape)
      return sign === 'proposed' ? { ...drawn(ink, from, to), colour: PENS.proposed.colour } : drawn(sign ?? ink, from, to)
    }),
    ...clear.map(({ from, to }) => drawn('far-edge', from, to)),
    ...waiting.map(([from, to]) => drawn('incomplete', from, to)),
  ]
}
