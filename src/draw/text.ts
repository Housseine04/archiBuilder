import { WIDTHS } from './font-widths'
import type { Font } from './look'

/**
 * Widths of Helvetica, in thousandths of the letter size, from the space to the tilde. The PDF uses this very font and the
 * SVG a font with the same widths, so the place that a text takes is known without a browser.
 */
const REGULAR = widths(
  '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 '
  + '1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 '
  + '333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584')
const STRONG = widths(
  '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 '
  + '975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 '
  + '333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584')
const OTHERS: Record<string, number> = { '²': 333, '³': 333, Ø: 778, ø: 611, '±': 584, '×': 584, '°': 400, '·': 278, '’': 222, '–': 556, '—': 1000, œ: 944, Œ: 1000, '…': 1000 }

const OWN = {
  serif: { regular: widths(WIDTHS.serif.regular), strong: widths(WIDTHS.serif.strong) },
  narrow: { regular: widths(WIDTHS.narrow.regular), strong: widths(WIDTHS.narrow.strong) },
  hand: { regular: widths(WIDTHS.hand.regular), strong: widths(WIDTHS.hand.strong) },
}

function widths(list: string): number[] {
  return list.split(' ').map(Number)
}

/** How a text is written. Without a font: Helvetica, that every reader of PDF files has. */
export interface Lettering {
  strong?: boolean | undefined
  font?: Font | undefined
}

export function textWidth(text: string, size: number, { strong, font }: Lettering = {}): number {
  if (font) {
    const table = OWN[font][strong ? 'strong' : 'regular']
    return ([...text].reduce((total, letter) => total + (table[placeOf(letter)] ?? 0), 0) * size) / 1000
  }
  const table = strong ? STRONG : REGULAR
  let total = 0
  for (const letter of text) {
    // An accented letter is as wide as the letter without its accent.
    total += OTHERS[letter] ?? table[letter.normalize('NFD').charCodeAt(0) - 32] ?? 556
  }
  return (total * size) / 1000
}

/** Letters that the fonts of every PDF reader have beyond the Latin alphabet of Western Europe. */
const MORE = [...'€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ']
/** What is written for the letters and signs that these fonts do not have, when it is more than taking an accent away. */
const INSTEAD: Record<string, string> = {
  Ł: 'L', ł: 'l', Đ: 'D', đ: 'd', Ħ: 'H', ħ: 'h', Ŧ: 'T', ŧ: 't', ı: 'i', Ŋ: 'N', ŋ: 'n', ẞ: 'SS', μ: 'µ',
  '\u2212': '–', '\u2010': '-', '\u2011': '-', '\u2044': '/', '′': "'", '″': '"', '≥': '>=', '≤': '<=', '≈': '~', '→': '->', '←': '<-', '∅': 'Ø', '⌀': 'Ø',
}

/** A text with the letters that both the PDF and the screen can show. The others become « ? », and the text is not complete. */
export function printable(text: string): { text: string; isComplete: boolean } {
  let isComplete = true
  const letters = [...text.normalize('NFC')].map((letter) => {
    if (/\s/.test(letter)) return ' '
    if (hasLetter(letter)) return letter
    // Marks that no letter carries and signs without width are not seen on the screen either.
    if (/[\p{M}\p{C}]/u.test(letter)) return ''
    const instead = [...letter.normalize('NFKD').replace(/\p{M}/gu, '')].map((part) => INSTEAD[part] ?? part)
    if (instead.length > 0 && instead.every((part) => [...part].every(hasLetter))) return instead.join('')
    isComplete = false
    return '?'
  })
  return { text: letters.join(''), isComplete }
}

const hasLetter = (letter: string) => placeOf(letter) >= 0

/** Where a letter stands in the tables of `WIDTHS`, or -1. */
function placeOf(letter: string): number {
  if (letter >= ' ' && letter <= '~') return letter.charCodeAt(0) - 32
  if (letter >= '\u00a1' && letter <= '\u00ff') return letter.charCodeAt(0) - 66
  const more = MORE.indexOf(letter)
  return more < 0 ? -1 : 190 + more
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
