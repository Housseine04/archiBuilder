import type { Id, Point } from '../core/types'
import { uncrowded } from './close-lines'
import type { Seen as Side, Stroke } from './outline'
import { line, type Line } from './paper'
import { PENS } from './pens'
import type { Sign } from './presentation'
import { inkOf, ownerOf, type Sight } from './sight'
import type { Ink, Mark, Spot } from './types'

/** On paper, in millimetres: a line that turns by less goes straight on. */
const STRAIGHT = 0.005
/** In metres: depths that differ by less are those of one surface that goes on. */
const SAME_DEPTH = 0.01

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
  lines: inOnePen(strokes).map(({ stroke: { from, to }, ink, shape }) => ({ from, to, ink, shape })),
  clear: clear.map(({ from, to }) => ({ from, to })),
  waiting, shown,
})

interface Drawn { stroke: Stroke; ink: Ink; shape: Id }

/** Where the step behind a line grows little by little, as along a round wall, the whole line has the pen of its longer part. */
function inOnePen(strokes: readonly Stroke[]): Drawn[] {
  const drawn = strokes.flatMap((stroke): Drawn[] => {
    const owner = ownerOf(stroke)
    return owner ? [{ stroke, ink: inkOf(stroke, owner), shape: owner.shape }] : []
  })
  const at = new Map<Point, Drawn[]>()
  const steps = drawn.filter(({ stroke: { left, right }, ink }) => left && right && (ink === 'edge' || ink === 'far-edge'))
  for (const one of steps) {
    for (const end of [one.stroke.from, one.stroke.to]) {
      const list = at.get(end)
      if (list) list.push(one)
      else at.set(end, [one])
    }
  }
  const taken = new Set<Drawn>()
  for (const one of steps) {
    if (taken.has(one)) continue
    taken.add(one)
    const all = [one]
    for (const { stroke } of all) {
      for (const [end, start] of [[stroke.from, stroke.to], [stroke.to, stroke.from]] as const) {
        const next = at.get(end)!.find((other) => !taken.has(other) && goesOn(start, end, other.stroke.from === end ? other.stroke.to : other.stroke.from)
          && isSameStep(stroke, other.stroke, end))
        if (!next) continue
        taken.add(next)
        all.push(next)
      }
    }
    const length = (ink: Ink) => all.reduce((sum, { stroke: { from, to }, ink: own }) => (own === ink ? sum + Math.hypot(to[0] - from[0], to[1] - from[1]) : sum), 0)
    const ink = length('edge') >= length('far-edge') ? 'edge' : 'far-edge'
    for (const part of all) part.ink = ink
  }
  return drawn
}

/** Two parts of a line have the same surfaces on both sides, and these are as far from each other where the parts meet. */
function isSameStep(a: Stroke, b: Stroke, [x, y]: Point): boolean {
  const depth = ({ front: { du, dv, d } }: Side) => du * x + dv * y + d
  const sides = ({ left, right }: Stroke) => [left!, right!].sort((p, q) => depth(p) - depth(q))
  return sides(a).every((side, i) => {
    const other = sides(b)[i]!
    return side.front.body.look.key === other.front.body.look.key && Math.abs(depth(side) - depth(other)) < SAME_DEPTH
  })
}

/** The lines of a view on paper. What is only proposed keeps its lines, in another colour. */
export function seenMarks({ lines, clear, waiting }: Seen, signOf: (id: Id) => Sign, mm: number): Mark[] {
  const drawn = (ink: Ink, from: Point, to: Point) => line(ink, [[from[0] * mm, from[1] * mm], [to[0] * mm, to[1] * mm]])
  return [
    ...uncrowded(straightOn(lines.map(({ from, to, ink, shape }) => {
      const sign = signOf(shape)
      return sign === 'proposed' ? { ...drawn(ink, from, to), colour: PENS.proposed.colour } : drawn(sign ?? ink, from, to)
    }))),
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
