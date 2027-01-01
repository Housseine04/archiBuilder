import { boxesMeet, boxOf, type Box } from '../plan/polygon'
import { line } from './paper'
import { PENS } from './pens'
import type { Ink, Mark, Spot } from './types'

/** On paper, in millimetres: two lines this close are one. */
const ONE_LINE = 0.06
/** A shorter dash says nothing. */
const SHORTEST = 0.3
/** Lines of the building, over which dashes would look like a smudge. */
const FULL: readonly Ink[] = ['cut', 'edge', 'far-edge', 'opening']

type Ends = readonly [Spot, Spot]

/** A line that is there, with its box, because most lines are far from each other. */
export interface Drawn {
  ends: Ends
  box: Box
}

/** The stretches of a line along which none of some marks runs. */
export function alone(points: Spot[], marks: readonly Mark[]): Spot[][] {
  const drawn = linesOf(marks)
  return joined(endsOf({ points, closed: false }).flatMap((ends) => freeOf(ends, drawn)))
}

/** Dashed lines without the stretches that run along a full line, or along other dashes that are already there. */
export function withoutDoubles(marks: readonly Mark[]): Mark[] {
  const drawn = linesOf(marks.filter(({ ink }) => FULL.includes(ink)))
  return marks.flatMap((mark): Mark[] => {
    if (mark.kind !== 'line' || !PENS[mark.ink].dash || mark.ink === 'incomplete') return [mark]
    const all = endsOf(mark)
    const free = all.map((ends) => freeOf(ends, drawn))
    const kept = free.every((parts, i) => parts.length === 1 && parts[0] === all[i]) ? [mark] : joined(free.flat()).map((points) => ({ ...mark, ...line(mark.ink, points) }))
    drawn.push(...linesOf(kept))
    return kept
  })
}

const linesOf = (marks: readonly Mark[]): Drawn[] =>
  marks.flatMap((mark) => (mark.kind === 'line' ? endsOf(mark) : [])).map((ends) => ({ ends, box: boxOf(ends) }))

const endsOf = ({ points, closed }: { points: Spot[]; closed: boolean }): Ends[] =>
  points.flatMap((to, i): Ends[] => (i > 0 ? [[points[i - 1]!, to]] : closed ? [[points.at(-1)!, to]] : []))

/** The stretches of a line along which no other one runs. */
export function freeOf(ends: Ends, others: readonly Drawn[], close = ONE_LINE): Ends[] {
  const [[x, y], [u, v]] = ends
  const length = Math.hypot(u - x, v - y)
  const [dx, dy] = [(u - x) / length, (v - y) / length]
  const box = boxOf(ends)
  const near = others.filter((other) => boxesMeet(box, other.box, close))
  const taken = near.flatMap((other): [number, number][] => {
    const [a, b] = other.ends.map(([p, q]) => ({ along: (p - x) * dx + (q - y) * dy, aside: (q - y) * dx - (p - x) * dy })).sort((p, q) => p.along - q.along) as [Place, Place]
    if (Math.abs(a.aside) > close || Math.abs(b.aside) > close || b.along <= SHORTEST || a.along >= length - SHORTEST || b.along - a.along <= SHORTEST) return []
    return [[a.along, b.along]]
  }).sort((a, b) => a[0] - b[0])
  if (taken.length === 0) return [ends]
  const at = (along: number): Spot => (along <= 0 ? ends[0] : along >= length ? ends[1] : [x + dx * along, y + dy * along])
  const free: Ends[] = []
  let from = 0
  for (const [start, end] of [...taken, [length, length]] as const) {
    if (start - from > SHORTEST) free.push([at(from), at(start)])
    from = Math.max(from, end)
  }
  return free
}

interface Place {
  along: number
  aside: number
}

/** Pieces that follow each other as one line, so that their dashes go on around the corners. */
function joined(pieces: readonly Ends[]): Spot[][] {
  const lines: Spot[][] = []
  for (const [from, to] of pieces) {
    const last = lines.at(-1)
    const end = last?.at(-1)
    if (last && end && end[0] === from[0] && end[1] === from[1]) last.push(to)
    else lines.push([from, to])
  }
  return lines
}
