import type { Font } from './look'
import { line, words, type Box } from './paper'
import { sizeWithin, textWidth, wrap } from './text'
import type { Ink, Mark, Note, Spot } from './types'

/** Heights of the letters of a title block, in millimetres. */
export const SIZE = { project: 5.6, name: 3.4, caption: 2.3, title: 6.4, scale: 4, note: 2.6, smallestNote: 1.8 }
/** Smaller letters are not read on paper, in millimetres. */
export const READABLE = 1.8
/** From one line of a text to the next, as a part of its size. */
export const LINE = 1.25
/** What the heading of the notes takes, with the white space under it. */
const headingOf = (letters: Letters) => sizeOf(SIZE.name, letters) + 2.5
/** How many open points are printed in full. The others are counted: a page full of small text is read by nobody. */
export const FEW = 5

/** Letters of a title block: a factor on all of them, and their font. */
export interface Letters {
  by: number
  font: Font | undefined
  /** None gets smaller than this where the factor was lowered to gain some room, in millimetres. */
  least?: number
}

export const sizeOf = (size: number, { by, least = 0 }: Letters): number => Math.max(size * by, Math.min(size, least))

/** Writes from the top of a box downwards. */
export interface Writer {
  marks: Mark[]
  y: number
  gap(mm: number): void
  write(ink: Ink, text: string, size: number, strong?: boolean): void
  /** Each name under its caption, two in a row when both are short. */
  pairs(list: readonly Named[]): void
}

export interface Named {
  label: string
  text: string
}

export function writerIn({ minX, maxX, maxY }: Pick<Box, 'minX' | 'maxX' | 'maxY'>, letters: Letters): Writer {
  const { by, font } = letters
  const marks: Mark[] = []
  const writer: Writer = {
    marks, y: maxY,
    gap(mm) { writer.y -= mm * by },
    write(ink, text, size, strong = false) { write(ink, text, size, strong, minX, maxX - minX) },
    pairs(list) {
      const half = (maxX - minX) / 2
      const isShort = (one: Named | undefined) => one !== undefined
        && Math.max(textWidth(one.text, sizeOf(SIZE.name, letters), { font }), textWidth(one.label, sizeOf(SIZE.caption, letters), { font })) <= half - 3
      for (let i = 0; i < list.length;) {
        const row = isShort(list[i]) && isShort(list[i + 1]) ? list.slice(i, i + 2) : list.slice(i, i + 1)
        const width = row.length > 1 ? half - 3 : maxX - minX
        i += row.length
        writer.gap(3.5)
        const top = writer.y
        const ends = row.map(({ label, text }, column) => {
          writer.y = top
          write('dimension', label, SIZE.caption, false, minX + column * half, width)
          writer.gap(0.4)
          write('text', text, SIZE.name, false, minX + column * half, width)
          return writer.y
        })
        writer.y = Math.min(...ends)
      }
    },
  }
  function write(ink: Ink, text: string, size: number, strong: boolean, x: number, width: number) {
    const own = sizeWithin(text, sizeOf(size, letters), width, { strong, font })
    for (const row of wrap(text, own, width, { strong, font })) {
      writer.y -= own * 0.8
      marks.push(words(ink, [x, writer.y], row, own, { align: 'left', strong, font }))
      writer.y -= own * (LINE - 0.8)
    }
  }
  return writer
}

/** The size, before the factor of the letters, that keeps a text on one row. */
export const inOneRow = (text: string, size: number, width: number, { by, font }: Letters): number =>
  Math.min(size, (width * 0.99) / textWidth(text, by, { font }))

const smallest = (letters: Letters) => sizeOf(SIZE.smallestNote, { ...letters, by: Math.min(1, letters.by) })

/** One line of the list, which can take several rows. */
interface Entry {
  text: string
  ink: Ink
  strong?: boolean
}

/** What is open, at most so many of them with the line that counts the others, then what is left out and what is to confirm. */
function entriesOf(notes: readonly Note[], most: number): Entry[] {
  const open = notes.filter(({ about }) => about === 'open')
  const others = countOf(open.slice(most))
  return [
    ...open.slice(0, most).map(({ text }): Entry => ({ text, ink: 'incomplete' })),
    ...(others > 0 ? [{ text: `${most > 0 ? '… et ' : ''}${others > 1 ? `${others} autres points` : 'un autre point'}, à lire dans l'application.`, ink: 'incomplete', strong: true } satisfies Entry] : []),
    ...notes.filter(({ about }) => about === 'left-out').map(({ text }): Entry => ({ text, ink: 'incomplete' })),
    ...notes.filter(({ about }) => about === 'proposed').map(({ text }): Entry => ({ text, ink: 'proposed' })),
    ...notes.filter(({ about }) => about === 'summary').map(({ text }): Entry => ({ text, ink: 'dimension' })),
  ]
}

const countOf = (notes: readonly Note[]) => notes.reduce((total, { count }) => total + count, 0)

/** Nothing is missing when there are only values to confirm: no heading says so. */
function headingFor(notes: readonly Note[]): string | null {
  const count = countOf(notes.filter(({ about }) => about === 'open'))
  if (count > 0) return `À compléter : ${count > 1 ? `${count} points` : '1 point'}`
  return notes.some(({ about }) => about === 'left-out') ? 'À compléter' : null
}

const rowsOf = ({ text, strong }: Entry, size: number, width: number, font: Font | undefined) => wrap(text, size, width - 3, { strong, font })
const highOf = (rows: readonly string[], size: number) => rows.length * size * LINE + size * 0.6

/** How high a list of notes would be with the smallest letters. */
export function leastHeight(notes: readonly Note[], width: number, letters: Letters): number {
  const { font } = letters
  const size = smallest(letters)
  return notes.length === 0 ? 0
    : (headingFor(notes) ? headingOf(letters) : 0) + entriesOf(notes, FEW).reduce((total, entry) => total + highOf(rowsOf(entry, size, width, font), size), 0)
}

/** The list of what is still open, from one box to the next. Where there is little room the letters get smaller, and then fewer points are printed. */
export function notesMarks(notes: readonly Note[], boxes: readonly Box[], letters: Letters): Mark[] {
  const { font } = letters
  const [first] = boxes
  if (notes.length === 0 || !first) return []
  const width = first.maxX - first.minX
  const heading = headingFor(notes)
  const marks: Mark[] = []
  if (heading) {
    const size = sizeOf(SIZE.name, letters)
    const own = Math.min(size, (size * width) / textWidth(heading, size, { strong: true, font }))
    marks.push(words('incomplete', [first.minX, first.maxY - size], heading, own, { align: 'left', strong: true, font }))
  }
  const own = heading ? boxes.map((box) => ({ ...box, maxY: box.maxY - headingOf(letters) })) : boxes
  for (let most = FEW; most >= 0; most--) {
    const entries = entriesOf(notes, most)
    for (let size = sizeOf(SIZE.note, letters); size > smallest(letters) - 0.05; size -= 0.1) {
      const list = listIn(own, entries, size, font)
      if (list.isWhole || (most === 0 && size - 0.1 <= smallest(letters) - 0.05)) return [...marks, ...list.marks]
    }
  }
  return marks
}

/** Written from the top of the first box. What has no place at the end is written under the last one rather than lost. */
function listIn(boxes: readonly Box[], entries: readonly Entry[], size: number, font: Font | undefined): { marks: Mark[]; isWhole: boolean } {
  const marks: Mark[] = []
  const isList = entries.length > 1
  let [at, y] = [0, boxes[0]!.maxY]
  for (const entry of entries) {
    const rows = rowsOf(entry, size, boxes[0]!.maxX - boxes[0]!.minX, font)
    while (at < boxes.length - 1 && y - highOf(rows, size) < boxes[at]!.minY) y = boxes[++at]!.maxY
    const { minX } = boxes[at]!
    y -= size * 0.6
    rows.forEach((row, i) => {
      y -= size * LINE
      if (i === 0 && isList && !entry.strong) marks.push(words(entry.ink, [minX, y], '·', size, { align: 'left', strong: true, font }))
      marks.push(words(entry.ink, [isList ? minX + 3 : minX, y], row, size, { align: 'left', strong: entry.strong, font }))
    })
  }
  return { marks, isWhole: y >= boxes[at]!.minY - 1e-6 }
}

/** Four equal parts, as long as a round number of metres allows. */
export function scaleBar(scale: number, [x, y]: Spot, width: number, letters: Letters): Mark[] {
  const { font } = letters
  const parts = 4
  const mm = 1000 / scale
  const unit = [50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1].find((metres) => metres * mm * parts <= width - 3) ?? 0.1
  const [step, high, size] = [unit * mm, 1.6, sizeOf(SIZE.caption, letters)]
  const figure = (i: number) => `${String(Math.round(unit * i * 10) / 10).replace('.', ',')}${i === parts ? ' m' : ''}`
  // Large figures would touch: every second one is enough, or only both ends.
  const widest = Math.max(...Array.from({ length: parts + 1 }, (_, i) => textWidth(figure(i), size, { font })))
  const every = [1, 2, 4].find((one) => widest + 0.5 <= step * one) ?? parts
  return Array.from({ length: parts + 1 }, (_, i): Mark[] => {
    const at = x + i * step
    return [
      ...(i < parts ? [line('frame', [[at, y], [at + step, y], [at + step, y + high], [at, y + high]], true)] : []),
      ...(i < parts && i % 2 === 0 ? [{ kind: 'area', ink: 'frame', rings: [[[at, y], [at + step, y], [at + step, y + high], [at, y + high]]] } satisfies Mark] : []),
      ...(i % every === 0 ? [words('text', [at, y + high + 1.4], figure(i), size, { align: i === 0 ? 'left' : 'centre', font })] : []),
    ]
  }).flat()
}

/** `north` is in degrees from the horizontal of the sheet, anticlockwise. */
export function northArrow(north: number, [x, y]: Spot, radius: number, { by, font }: Letters): Mark[] {
  const at = (degrees: number, distance: number): Spot => {
    const angle = ((north + degrees) * Math.PI) / 180
    return [x + distance * Math.cos(angle), y + distance * Math.sin(angle)]
  }
  const size = SIZE.scale * by
  const [tip, back] = [at(0, radius), at(180, radius * 0.45)]
  const [left, right] = [at(145, radius), at(-145, radius)]
  const letter = at(0, radius + 1.2 + size / 2)
  return [
    { kind: 'arc', ink: 'dimension', centre: [x, y], radius, from: 0, to: 360 },
    { kind: 'area', ink: 'frame', rings: [[tip, left, back]] },
    line('frame', [tip, left, back, right], true),
    line('frame', [tip, back]),
    words('text', [letter[0], letter[1] - size * 0.36], 'N', size, { strong: true, font }),
  ]
}
