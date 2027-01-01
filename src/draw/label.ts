import { READABLE } from './block-parts'
import type { Font } from './look'
import { words, type Box } from './paper'
import { bestPlace, placesIn } from './place'
import { inTwo, textWidth } from './text'
import type { Ink, Mark, Spot } from './types'

/** One line of a label. */
export interface Row {
  text: string
  size: number
  strong: boolean
  ink: Ink
  font: Font | undefined
}

/** One way to write a label. The cost grows as it gets harder to read. */
interface Setting {
  rows: Row[]
  width: number
  height: number
  cost: number
}

/** A label at its place. The cost counts what it covers, how far it is from where it is wanted, and its setting. */
interface Label {
  marks: Mark[]
  box: Box
  cost: number
}

/** From one row to the next, as a part of the size. */
const LINE = 1.25
/** Smaller letters. None of the usual ones gets too small to be read. */
const SMALLER = [{ by: 1, cost: 0 }, { by: 0.85, cost: 6 }, { by: 0.7, cost: 14 }, { by: 0.6, cost: 26 }]
const TWO_ROWS = 4
/** "Chambre 4" is not cut before its number. */
const SHORTEST = 2
/** What a millimetre away from the wanted place costs. */
const PULL = 0.25

/** The ways to write a label, the most readable first. Its first row can be written on two rows. */
export function settingsOf([first, ...others]: readonly [Row, ...Row[]]): Setting[] {
  const halves = inTwo(first.text, first.size, first)
  const isWorthIt = halves?.every((half) => half.length > SHORTEST)
  const ways: { rows: Row[]; cost: number }[] = [
    { rows: [first, ...others], cost: 0 },
    ...(halves && isWorthIt ? [{ rows: [...halves.map((text) => ({ ...first, text })), ...others], cost: TWO_ROWS }] : []),
  ]
  return SMALLER.flatMap(({ by, cost }) => ways.map((way): Setting => {
    const rows = way.rows.map((row) => ({ ...row, size: Math.max(row.size * by, Math.min(row.size, READABLE)) }))
    return {
      rows, cost: way.cost + cost,
      width: Math.max(...rows.map((row) => textWidth(row.text, row.size, row))),
      height: rows.reduce((total, { size }) => total + size * LINE, 0),
    }
  })).sort((a, b) => a.cost - b.cost)
}

/** The best way and the best place for a label in a rectangle. Null when it has no place there with a weight. */
export function settle(settings: readonly Setting[], wanted: Spot, within: Box, step: number, weightAt: (box: Box) => number | null): Label | null {
  let best: Label | null = null
  for (const { rows, width, height, cost } of settings) {
    if (best && best.cost <= cost) break
    const boxAt = ([x, y]: Spot): Box => ({ minX: x - width / 2, maxX: x + width / 2, minY: y - height / 2, maxY: y + height / 2 })
    const centres = { minX: within.minX + width / 2, maxX: within.maxX - width / 2, minY: within.minY + height / 2, maxY: within.maxY - height / 2 }
    const found = bestPlace(placesIn(centres, step), wanted, (spot) => weightAt(boxAt(spot)), PULL)
    if (found && (!best || found.weight + cost < best.cost)) best = { marks: rowsAt(rows, found.place, height), box: boxAt(found.place), cost: found.weight + cost }
  }
  return best
}

function rowsAt(rows: readonly Row[], [x, y]: Spot, height: number): Mark[] {
  let top = y + height / 2
  return rows.map(({ text, size, strong, ink, font }) => {
    top -= size * LINE
    return words(ink, [x, top + size * 0.35], text, size, { strong, font })
  })
}
