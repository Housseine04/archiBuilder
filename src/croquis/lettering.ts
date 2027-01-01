import type { Spot } from '../draw/types'
import { printable } from '../draw/text'
import { random } from '../library/random'
import { seedOf } from './chance'
import { letterOf } from './letters'
import type { Pad } from './pad'
import type { Colour } from './tools'

/** Compared with the height of the capitals. */
const BETWEEN = { letters: 0.24, words: 0.62, lines: 1.75 }
/** Every line climbs a little, as when one writes without a rule. */
const CLIMB = 0.008

/** Units that are written in small letters after a figure. */
const UNITS = /(\d\s?)(km|cm|m|h)(?=[²³\s),.;:/]|$)/g

/** What the hand writes: capitals, except the units of the figures. */
const spelled = (text: string): string => {
  const plain = printable(text).text
  const isUnit = new Set<number>()
  for (const { index, 1: before, 2: unit } of plain.matchAll(UNITS)) for (let i = 0; i < unit!.length; i++) isUnit.add(index + before!.length + i)
  return [...plain].map((character, i) => (isUnit.has(i) ? character : capitals(character))).join('')
}

const capitals = (character: string) => (character === 'œ' || character === 'Œ' ? 'OE' : character === 'æ' || character === 'Æ' ? 'AE' : character === '²' || character === '³' ? character : character.toUpperCase())

/** In millimetres, for capitals of this height. */
export function writtenWidth(text: string, size: number): number {
  let width = 0
  for (const character of spelled(text)) width += character === ' ' ? BETWEEN.words : letterOf(character).width + BETWEEN.letters
  return Math.max(0, width - BETWEEN.letters) * size
}

/** A figure stays with what it counts. */
const TIES = /(\d) (?=(?:km|cm|m|h|m²|juin|déc|sept)(?![\p{L}])|\d)|(?<=\d h) (?=\d)| (?=[:;!?»])/gu

/** Lines no longer than a width. A long word keeps its line. */
export function writtenLines(text: string, size: number, width: number): string[] {
  const tied = text.replace(TIES, '$1\u00a0')
  return tied.split('\n').flatMap((part) => part.split(' ').map((word) => word.replaceAll('\u00a0', ' ')).reduce<string[]>((lines, word) => {
    const last = lines.at(-1)
    if (last !== undefined && writtenWidth(`${last} ${word}`, size) <= width) return [...lines.slice(0, -1), `${last} ${word}`]
    return [...lines, word]
  }, []))
}

/** Height of some lines, from the head of the first to the feet of the last. */
export const writtenHeight = (lines: number, size: number) => size * (1 + (lines - 1) * BETWEEN.lines)

export interface Writing {
  size: number
  colour?: Colour
  align?: 'left' | 'centre' | 'right'
  /** A factor on the width of the pen. */
  wide?: number
}

/** Writes lines under each other. `at` is at the feet of the first one. */
export function write(pad: Pad, lines: readonly string[], at: Spot, { size, colour = 'line', align = 'left', wide = 1 }: Writing): void {
  lines.forEach((line, row) => {
    const width = writtenWidth(line, size)
    let x = at[0] - (align === 'left' ? 0 : align === 'right' ? width : width / 2)
    const y = at[1] - row * size * BETWEEN.lines
    const next = random(seedOf(pad.hand.seed, line))
    const loose = 0.25 + 0.75 * pad.hand.looseness
    const start = x
    for (const character of spelled(line)) {
      if (character === ' ') {
        x += BETWEEN.words * size
        continue
      }
      const letter = letterOf(character)
      const [tall, fat, lean, drop] = [1 + (next() - 0.5) * 0.14 * loose, 1 + (next() - 0.5) * 0.16 * loose, (next() - 0.35) * 0.12 * loose, (next() - 0.5) * 0.09 * loose]
      for (const stroke of letter.strokes) {
        const [dx, dy] = [(next() - 0.5) * 0.05 * loose, (next() - 0.5) * 0.05 * loose]
        pad.pen(stroke.map(([u, v]): Spot => [
          x + (u * fat + v * lean + dx) * size,
          y + (v * tall + drop + dy) * size + (x - start) * CLIMB,
        ]), size, colour, wide)
      }
      x += (letter.width + BETWEEN.letters) * size
    }
  })
}
