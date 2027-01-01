import { clean } from '../core/values'

/** A figure along one direction of a sheet: its two ends in pixels, and the length that is written. */
export interface Span {
  id: string
  from: number
  to: number
  length: number
  /** Where its line is, across this direction, in pixels. */
  line: number
}

/** From pixels to metres along one direction, so that what is written is right and the rest follows. */
export interface Axis {
  /** As measured between the nearest figures. */
  metres(at: number): number
  /** Where the figures end, in metres, from the first to the last. */
  written: readonly number[]
  /** The figures that the others contradict, with the length that the others give. */
  disputed: ReadonlyArray<{ id: string; length: number }>
}

/** How much more a written figure counts than a place on the picture. */
const WRITTEN = 1e4
const ROUNDS = 25
/** How much less a mere alignment counts than a figure. */
const ALIGNED = 0.2
/** Below this, in metres, the solution is exact. Figures that disagree by less than a rounding are not disputed. */
const EXACT = 1e-4
const ROUNDING = 0.01

/**
 * Places the ends of all the figures together. When some disagree, most of them stay exact and the others are said to be disputed:
 * the error is not shared between all. `near` is the distance below which two ends are the same line of the drawing, in pixels.
 */
export function axisOf(spans: readonly Span[], scale: number, near: number): Axis {
  const nodes: Array<{ at: number; count: number; line: number }> = []
  const nodeOf = (at: number, line: number) => {
    const there = nodes.findIndex((node) => Math.abs(node.at - at) <= near && Math.abs(node.line - line) <= near)
    if (there < 0) return nodes.push({ at, count: 1, line }) - 1
    const node = nodes[there]!
    node.at = (node.at * node.count + at) / (node.count + 1)
    node.count++
    return there
  }
  const links = spans.map(({ id, from, to, length, line }) => ({ id, from: nodeOf(Math.min(from, to), line), to: nodeOf(Math.max(from, to), line), length }))
    .filter(({ from, to }) => from !== to)
  // Ends of two lines of figures that look aligned are at the same place, unless the figures say otherwise.
  const same = nodes.flatMap((node, i) => nodes.flatMap((other, j) => (j > i && Math.abs(node.at - other.at) <= near ? [{ from: i, to: j, length: 0 }] : [])))

  let places = nodes.map(({ at }) => at * scale)
  const all = [...links.map((link) => ({ ...link, trust: 1 })), ...same.map((link) => ({ ...link, trust: ALIGNED }))]
  const weights = all.map(({ trust }) => trust)
  for (let round = 0; round < ROUNDS && nodes.length > 0; round++) {
    places = solved(nodes, all, weights, scale)
    all.forEach(({ from, to, length, trust }, i) => {
      weights[i] = (trust * EXACT) / Math.max(EXACT, Math.abs(places[to]! - places[from]! - length))
    })
  }
  // The figures are exact to the millimetre: what is left is the noise of the calculation.
  places = places.map((place) => place - places[0]! + Math.round(places[0]! * 1000) / 1000)
  const disputed = links.flatMap(({ id, from, to, length }) => {
    const found = places[to]! - places[from]!
    return Math.abs(found - length) > ROUNDING ? [{ id, length: clean(Math.round(found * 1000) / 1000) }] : []
  })

  const known = nodes.map(({ at }, i) => ({ at, place: clean(Math.round(places[i]! * 1000) / 1000) })).sort((a, b) => a.at - b.at)
  return {
    disputed,
    written: [...new Set(known.map(({ place }) => place))].sort((a, b) => a - b),
    metres(at) {
      const next = known.findIndex((node) => node.at > at)
      const [before, after] = [known[next < 0 ? known.length - 1 : next - 1], next < 0 ? undefined : known[next]]
      if (!before) return after ? after.place - (after.at - at) * scale : at * scale
      if (!after) return before.place + (at - before.at) * scale
      return before.place + ((at - before.at) / (after.at - before.at)) * (after.place - before.place)
    },
  }
}

type Link = { from: number; to: number; length: number }

/** Least squares: every node near its place on the picture, every figure at its length. */
function solved(nodes: ReadonlyArray<{ at: number; count: number }>, links: readonly Link[], weights: readonly number[], scale: number): number[] {
  const size = nodes.length
  const rows = nodes.map(({ at, count }, i) => {
    const row = new Float64Array(size + 1)
    row[i] = count
    row[size] = count * at * scale
    return row
  })
  links.forEach(({ from, to, length }, i) => {
    const weight = WRITTEN * weights[i]!
    rows[from]![from]! += weight
    rows[to]![to]! += weight
    rows[from]![to]! -= weight
    rows[to]![from]! -= weight
    rows[to]![size]! += weight * length
    rows[from]![size]! -= weight * length
  })
  for (let i = 0; i < size; i++) {
    const row = rows[i]!
    for (let below = i + 1; below < size; below++) {
      const factor = rows[below]![i]! / row[i]!
      if (factor !== 0) for (let j = i; j <= size; j++) rows[below]![j]! -= factor * row[j]!
    }
  }
  const places = new Array<number>(size).fill(0)
  for (let i = size - 1; i >= 0; i--) {
    let sum = rows[i]![size]!
    for (let j = i + 1; j < size; j++) sum -= rows[i]![j]! * places[j]!
    places[i] = sum / rows[i]![i]!
  }
  return places
}
