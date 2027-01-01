import type { Id, Point } from '../core/types'
import { line, type Line } from './paper'
import { PENS } from './pens'
import type { Sign } from './presentation'
import { inkOf, ownerOf, type Sight } from './sight'
import type { Ink, Mark, Spot } from './types'

/** On paper, in millimetres: a line that turns by less goes straight on. */
const STRAIGHT = 0.005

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
    ...straightOn(lines.map(({ from, to, ink, shape }) => {
      const sign = signOf(shape)
      return sign === 'proposed' ? { ...drawn(ink, from, to), colour: PENS.proposed.colour } : drawn(sign ?? ink, from, to)
    })),
    ...clear.map(({ from, to }) => drawn('far-edge', from, to)),
    ...waiting.map(([from, to]) => drawn('incomplete', from, to)),
  ]
}

/** Lines of one pen that go straight on are one line: otherwise their joints show as dots. */
function straightOn(lines: readonly Line[]): Line[] {
  const at = new Map<string, Line[]>()
  const keyOf = ({ ink, colour }: Line, [x, y]: Spot) => `${ink} ${colour ?? ''} ${x} ${y}`
  for (const one of lines) {
    for (const end of one.points) {
      const key = keyOf(one, end)
      const list = at.get(key)
      if (list) list.push(one)
      else at.set(key, [one])
    }
  }
  const taken = new Set<Line>()
  /** The far end of a line from `from` to `to`, with everything that goes on behind `to`. */
  const endOf = (one: Line, from: Spot, to: Spot): Spot => {
    for (let end = to; ;) {
      const next = at.get(keyOf(one, end))!.flatMap((other) => {
        const [a, b] = other.points as [Spot, Spot]
        const far = a[0] === end[0] && a[1] === end[1] ? b : a
        return !taken.has(other) && goesOn(from, end, far) ? [{ other, far }] : []
      })[0]
      if (!next) return end
      taken.add(next.other)
      end = next.far
    }
  }
  return lines.flatMap((one) => {
    if (taken.has(one)) return []
    taken.add(one)
    const [from, to] = one.points as [Spot, Spot]
    const end = endOf(one, from, to)
    return [{ ...one, points: [endOf(one, end, from), end] }]
  })
}

function goesOn([ax, ay]: Spot, [bx, by]: Spot, [cx, cy]: Spot): boolean {
  const [dx, dy] = [cx - ax, cy - ay]
  const length = Math.hypot(dx, dy)
  const along = ((bx - ax) * dx + (by - ay) * dy) / length
  return along > 0 && along < length && Math.abs((bx - ax) * dy - (by - ay) * dx) / length < STRAIGHT
}
