import type { Point } from '../core/types'

/** The straight steps of an arc turn at most this much from one to the next, in radians. */
const TURN = Math.PI / 8 + 0.01
/** The steps of one arc have the same length, this close, as a part of it. */
const ALIKE = 0.01

/** For each side of a ring that is a step of an arc, how far that arc goes along the first axis: to its top, or to its end. Null for a straight side. */
export function topsOfArcs(ring: readonly Point[]): Array<number | null> {
  const isRound = roundSides(ring)
  const count = ring.length
  const xOf = (corner: number) => ring[(corner + count) % count]![0]
  /** From a side on, as long as the arc goes on in the same direction. */
  const walk = (side: number, step: 1 | -1) => {
    const ahead = (one: number) => xOf(step === 1 ? one + 1 : one)
    const way = Math.sign(ahead(side) - ahead(side - step))
    let last = side
    while (isRound[(last + step + count) % count]! && Math.sign(ahead(last + step) - ahead(last)) === way && Math.abs(last - side) < count) last += step
    return ahead(last)
  }
  return ring.map(([x], i) => {
    if (!isRound[i]) return null
    const [before, after] = [walk(i, -1), walk(i, 1)]
    return Math.abs(before - x) < Math.abs(after - x) ? before : after
  })
}

/** The side `i` begins at the corner `i`. Where an arc is cut, its last step is shorter. */
function roundSides(ring: readonly Point[]): boolean[] {
  const count = ring.length
  const at = (i: number) => ring[(i + count) % count]!
  const lengths = ring.map(([x, y], i) => Math.hypot(at(i + 1)[0] - x, at(i + 1)[1] - y))
  /** From the side before a corner to the one after it. */
  const turns = ring.map(([x, y], i) => {
    const [[ax, ay], [bx, by]] = [at(i - 1), at(i + 1)]
    return Math.atan2((x - ax) * (by - y) - (y - ay) * (bx - x), (x - ax) * (bx - x) + (y - ay) * (by - y))
  })
  const isBent = turns.map((turn) => Math.abs(turn) > 1e-4 && Math.abs(turn) < TURN)
  const isStep = ring.map((_, i) => [[i, i - 1], [i + 1, i + 1]].some(([corner, other]) =>
    isBent[(corner! + count) % count]! && Math.abs(lengths[(other! + count) % count]! - lengths[i]!) < ALIKE * lengths[i]!))
  return ring.map((_, i) => isStep[i]! || [[i, i - 1], [i + 1, i + 1]].some(([corner, other]) =>
    isBent[(corner! + count) % count]! && isStep[(other! + count) % count]! && lengths[i]! < lengths[(other! + count) % count]!))
}
