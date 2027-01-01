import type { Spot } from '../draw/types'

/** Strokes shorter than this are not worth lifting the hand, in millimetres. */
const SHORTEST = 0.35

interface Hatching {
  /** In degrees. */
  angle: number
  step: number
  /** One stroke passes here, so that the others stay where they are when the surface changes. */
  origin: Spot
}

/** Parallel strokes over a surface given by its rings, even-odd, less other surfaces that may cover each other. */
export function stretches(rings: readonly Spot[][], without: readonly (readonly Spot[][])[], { angle, step, origin }: Hatching): [Spot, Spot][] {
  const turn = (angle * Math.PI) / 180
  const [dx, dy] = [Math.cos(turn), Math.sin(turn)]
  const flat = ([x, y]: Spot): Spot => [(x - origin[0]) * dx + (y - origin[1]) * dy, (y - origin[1]) * dx - (x - origin[0]) * dy]
  const back = (u: number, v: number): Spot => [origin[0] + u * dx - v * dy, origin[1] + u * dy + v * dx]
  const rowsOf = (list: readonly Spot[][]) => crossingsOf(list.map((ring) => ring.map(flat)), step)
  const crossings = rowsOf(rings)
  const taken = without.map(rowsOf)
  return [...crossings].sort(([a], [b]) => a - b).flatMap(([row, inside]) => {
    const v = (row + 0.5) * step
    return less(spans(inside), taken.flatMap((rows) => spans(rows.get(row) ?? []))).filter(([from, to]) => to - from > SHORTEST).map(([from, to]): [Spot, Spot] => [back(from, v), back(to, v)])
  })
}

/** Where each row meets the sides of the rings. */
function crossingsOf(rings: readonly Spot[][], step: number): Map<number, number[]> {
  const rows = new Map<number, number[]>()
  for (const ring of rings) {
    ring.forEach(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % ring.length]!
      const last = Math.ceil(Math.max(ay, by) / step - 0.5)
      for (let row = Math.ceil(Math.min(ay, by) / step - 0.5); row <= last; row++) {
        const v = (row + 0.5) * step
        // A side that lies along a row does not cross it, whatever the rounding of its ends.
        if (ay > v === by > v) continue
        const at = ax + ((bx - ax) * (v - ay)) / (by - ay)
        const list = rows.get(row)
        if (list) list.push(at)
        else rows.set(row, [at])
      }
    })
  }
  return rows
}

type Span = [from: number, to: number]

function spans(crossings: number[]): Span[] {
  const sorted = [...crossings].sort((a, b) => a - b)
  return sorted.flatMap((from, i): Span[] => (i % 2 === 0 && sorted[i + 1] !== undefined ? [[from, sorted[i + 1]!]] : []))
}

function less(all: Span[], taken: Span[]): Span[] {
  return taken.reduce((left, [start, end]) => left.flatMap(([from, to]): Span[] => {
    if (end <= from || start >= to) return [[from, to]]
    return [...(start > from ? [[from, start] as Span] : []), ...(end < to ? [[end, to] as Span] : [])]
  }), all)
}
