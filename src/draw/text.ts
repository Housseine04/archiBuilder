import { FURTHER, LETTERS, WIDTHS } from './font-widths'
import type { FontName } from './fonts'
import type { Font } from './look'

const WIDE = Object.fromEntries(Object.entries(WIDTHS).map(([font, { regular, strong }]) => [font, { regular: widths(regular), strong: widths(strong) }])) as
  Record<FontName, { regular: number[]; strong: number[] }>

function widths(list: string): number[] {
  return list.split(' ').map(Number)
}

/** Where a letter stands in the tables of widths. A letter of both lists counts as one that every font has. */
const PLACES = new Map([...LETTERS, ...FURTHER].map((letter, i) => [letter, i] as const).reverse())
const isCommon = (letter: string) => (PLACES.get(letter) ?? Infinity) < LETTERS.length

/** How a text is written. Without a font: with the usual one, which is as wide as Helvetica and Arial. */
export interface Lettering {
  strong?: boolean | undefined
  font?: Font | undefined
}

/** The font that a text is written with: the one that is wanted, or the usual one when it lacks a letter. */
export const fontFor = (text: string, font: Font | undefined): Font | undefined =>
  (font && [...text].every(isCommon) ? font : undefined)

/** What cannot be printed will be a « ? ». */
const UNKNOWN = PLACES.get('?')!

export function textWidth(text: string, size: number, { strong, font }: Lettering = {}): number {
  const table = WIDE[fontFor(text, font) ?? 'sans'][strong ? 'strong' : 'regular']
  let total = 0
  for (const letter of text) total += table[PLACES.get(letter) ?? UNKNOWN]!
  return (total * size) / 1000
}

/** Signs that every font writes in the same way as another one. */
const SAME: Record<string, string> = { μ: 'µ', '\u2212': '–', '\u2010': '-', '\u2011': '-', '\u2044': '/', '′': "'", '″': '"', '∅': 'Ø', '⌀': 'Ø' }
/** What is written for the letters and signs that a font does not have, when it is more than taking an accent away. */
const INSTEAD: Record<string, string> = {
  Ł: 'L', ł: 'l', Đ: 'D', đ: 'd', Ħ: 'H', ħ: 'h', Ŧ: 'T', ŧ: 't', ı: 'i', Ŋ: 'N', ŋ: 'n', ẞ: 'SS', '≥': '>=', '≤': '<=', '≈': '~', '→': '->', '←': '<-',
}

/** A text with the letters that both the PDF and the screen can show. The others lose their accent or become « ? », and the text is not complete. */
export const printable = (text: string): { text: string; isComplete: boolean } => spelled(text, (letter) => PLACES.has(letter))

/** A text for a hand that only knows the letters of Western Europe. */
export const plain = (text: string): string => spelled(text, isCommon).text

function spelled(text: string, hasLetter: (letter: string) => boolean): { text: string; isComplete: boolean } {
  let isComplete = true
  const letters = [...text.normalize('NFC')].map((letter) => {
    if (/\s/.test(letter)) return ' '
    const own = SAME[letter] ?? letter
    if (hasLetter(own)) return own
    // Marks that no letter carries and signs without width are not seen on the screen either.
    if (/[\p{M}\p{C}]/u.test(letter)) return ''
    isComplete = false
    const instead = [...letter.normalize('NFKD').replace(/\p{M}/gu, '')].map((part) => INSTEAD[part] ?? part)
    return instead.length > 0 && instead.every((part) => [...part].every(hasLetter)) ? instead.join('') : '?'
  })
  return { text: letters.join(''), isComplete }
}

/** The spaces that a line never breaks at: inside « », before ; : ! ? and between a figure and its unit. */
const TIED = /(?<=«) | (?=[»;:!?])|(?<=\d) (?=(?:m[²³]?|mm|cm)(?![\p{L}\d]))/gu

/** What a line can break after: a space, which then disappears, or a hyphen inside a word. */
const partsOf = (text: string): string[] => text.replace(TIED, '\u00a0').match(/-*[^ -]+-* ?|-+ ?| /g) ?? []

const joined = (parts: readonly string[]) => parts.join('').trim().replaceAll('\u00a0', ' ')

/** Lines no wider than a width. A word that is too long keeps its own line. */
export function wrap(text: string, size: number, width: number, how: Lettering = {}): string[] {
  const lines: string[][] = [[]]
  for (const part of partsOf(text)) {
    const line = lines.at(-1)!
    if (line.length > 0 && textWidth(joined([...line, part]), size, how) > width) lines.push([part])
    else line.push(part)
  }
  return lines.map(joined).filter((line) => line !== '')
}

/** The largest size, up to the one that is wanted, at which no word is wider than a width. */
export function sizeWithin(text: string, size: number, width: number, how: Lettering = {}): number {
  const widest = Math.max(0, ...partsOf(text).map((part) => textWidth(joined([part]), size, how)))
  return widest > width ? (size * width) / widest : size
}

/** A text on two lines that are as short as possible, or null when it is a single word. */
export function inTwo(text: string, size: number, how: Lettering = {}): [string, string] | null {
  const parts = partsOf(text)
  const width = (lines: readonly string[]) => Math.max(...lines.map((line) => textWidth(line, size, how)))
  const breaks = parts.slice(1).map((_, i): [string, string] => [joined(parts.slice(0, i + 1)), joined(parts.slice(i + 1))])
  return breaks.sort((a, b) => width(a) - width(b))[0] ?? null
}
