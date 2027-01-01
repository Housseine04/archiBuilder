import { metres } from './french'
import { pointAt, segmentsOf } from './path'
import type { Path, Stair } from './types'

/** The steps follow a bend of the centre line that is gentler than this, in radians. A sharper one is a corner. */
const BEND = (5 * Math.PI) / 180
/** Lengths that differ by less than this are the same, in metres. */
const SAME = 1e-6

export interface Corner {
  /** Distance along the centre line. */
  at: number
  /** In radians, positive to the left. */
  turn: number
}

/** Steps between two flat places. The last riser is the edge of a landing, or of the floor where the stair arrives. */
export interface Flight {
  /** Distances along the centre line of the first and of the last riser. */
  from: number
  to: number
  risers: number
}

export interface Flights {
  flights: Flight[]
  /** The length of a step on the centre line, the same everywhere. */
  going: number
  /** The lengths left between two corners where no step fits, so that they share one landing. The well of a U is not one of them. */
  tight: number[]
}

/** The corners of a centre line. */
export function cornersOf(path: Path): Corner[] {
  let at = 0
  return segmentsOf(path, false).slice(0, -1).flatMap(({ length }) => {
    at += length
    const [[ax, ay], [bx, by]] = [pointAt(path, at - SAME).direction, pointAt(path, at + SAME).direction]
    const turn = Math.atan2(ax * by - ay * bx, ax * bx + ay * by)
    return Math.abs(turn) > BEND ? [{ at, turn }] : []
  })
}

/** How far a landing goes before and after a corner: up to the inside of the turn, and never less than a square. */
export const reachOf = ({ turn }: Corner, width: number) => (width / 2) * Math.max(1, Math.tan(Math.abs(turn) / 2))

/**
 * Shares the risers between the flights. All the steps have the same length, as large as the shortest flight allows, and
 * the landings take what is left. Without landings the stair is a single flight. Gives the reason, in French, when it cannot be done.
 */
export function flightsOf({ path, corners }: Pick<Stair, 'path' | 'corners'>, width: number, risers: number): Flights | { reason: string } {
  const length = segmentsOf(path, false).reduce((sum, one) => sum + one.length, 0)
  const turns = corners === 'landing' ? cornersOf(path) : []
  const [first, last] = [turns[0], turns.at(-1)]
  if (!first || !last) return { flights: [{ from: 0, to: length, risers }], going: length / (risers - 1), tight: [] }

  const tooNear = (gap: number, corner: Corner, ends: string) =>
    gap < reachOf(corner, width) - SAME ? { reason: `il n'y a que ${metres(gap)} entre ${ends}, et le palier en demande ${metres(reachOf(corner, width))}` } : undefined
  const near = tooNear(first.at, first, 'son départ et son premier angle') ?? tooNear(length - last.at, last, 'son dernier angle et son arrivée')
  if (near) return near

  /** The parts between the landings, longest possible, with the two turns around those in the middle. */
  let parts = [
    { from: 0, to: first.at - reachOf(first, width), comesBack: false },
    ...turns.slice(1).map((next, i) => {
      const before = turns[i]!
      return { from: before.at + reachOf(before, width), to: next.at - reachOf(next, width), comesBack: before.turn * next.turn > 0 }
    }).filter(({ from, to }) => to - from > SAME),
    { from: last.at + reachOf(last, width), to: length, comesBack: false },
  ]
  const tight: number[] = []
  let counts = shared(parts.map(lengthOf), risers)
  for (;;) {
    const without = parts.filter((_, i) => i > 0 && i < parts.length - 1 && counts[i]! < 2).sort((a, b) => lengthOf(a) - lengthOf(b))[0]
    if (!without) break
    if (!without.comesBack) tight.push(lengthOf(without))
    parts = parts.filter((part) => part !== without)
    counts = shared(parts.map(lengthOf), risers)
  }

  if (risers <= parts.length) return { reason: `il faut au moins ${parts.length + 1} contremarches pour ses ${parts.length} volées` }
  const going = Math.min(...parts.flatMap((part, i) => (counts[i]! > 1 ? [lengthOf(part) / (counts[i]! - 1)] : [])))
  if (going < SAME) return { reason: 'ses paliers ne laissent aucune place à ses marches' }
  const flights = parts.map(({ from, to }, i): Flight => {
    const taken = (counts[i]! - 1) * going
    // A stair starts and arrives where it was drawn.
    const start = i === 0 ? from : i === parts.length - 1 ? to - taken : (from + to - taken) / 2
    return { from: start, to: start + taken, risers: counts[i]! }
  })
  return { flights, going, tight }
}

const lengthOf = ({ from, to }: { from: number; to: number }) => Math.max(0, to - from)

/** One riser for each flight, then the others where the steps stay longest. */
function shared(lengths: readonly number[], risers: number): number[] {
  const counts = lengths.map(() => 1)
  for (let left = risers - lengths.length; left > 0; left--) {
    const goings = lengths.map((length, i) => length / counts[i]!)
    const longest = Math.max(...goings)
    counts[goings.findIndex((going) => going > longest - SAME)]!++
  }
  return counts
}

/** Where a stair has climbed some of its risers, as a distance along its centre line: in the middle of a landing when it is there. */
export function placeAfter({ flights, going }: Flights, climbed: number): number {
  let before = 0
  for (const [i, { from, risers }] of flights.entries()) {
    const within = climbed - before
    const next = flights[i + 1]
    if (!next || within <= risers - 1) return from + within * going
    before += risers
    if (within < risers) return (from + (risers - 1) * going + next.from) / 2
  }
  return 0
}
