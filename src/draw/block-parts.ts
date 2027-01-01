import type { Font } from './look'
import { line, words, type Box } from './paper'
import { sizeWithin, textWidth, wrap } from './text'
import type { Ink, Mark, Spot } from './types'

/** Heights of the letters of a title block, in millimetres. */
export const SIZE = { project: 5.6, name: 3.4, caption: 2.3, title: 6.4, scale: 4, note: 2.6, smallestNote: 1.8 }
/** From one line of a text to the next, as a part of its size. */
export const LINE = 1.25
/** What the heading of the open questions takes, with the white space around it. */
const headingOf = (by: number) => 4.6 + SIZE.name * by
const QUESTIONS = 'À compléter ou à confirmer'

/** Letters of a title block: a factor on all of them, and their font. */
export interface Letters {
  by: number
  font: Font | undefined
}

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

export function writerIn({ minX, maxX, maxY }: Pick<Box, 'minX' | 'maxX' | 'maxY'>, { by, font }: Letters): Writer {
  const marks: Mark[] = []
  const writer: Writer = {
    marks, y: maxY,
    gap(mm) { writer.y -= mm * by },
    write(ink, text, size, strong = false) { write(ink, text, size, strong, minX, maxX - minX) },
    pairs(list) {
      const half = (maxX - minX) / 2
      const isShort = (one: Named | undefined) => one !== undefined
        && Math.max(textWidth(one.text, SIZE.name * by, { font }), textWidth(one.label, SIZE.caption * by, { font })) <= half - 3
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
    const own = sizeWithin(text, size * by, width, { strong, font })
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

/** How high a list of open questions would be with the smallest letters. */
export function leastHeight(notes: readonly string[], width: number, { by, font }: Letters): number {
  const size = smallest(by)
  return notes.length === 0 ? 0 : headingOf(by) + notes.reduce((total, note) => total + wrap(note, size, width - 3, { font }).length * size * LINE + size * 0.6, 0) + size * 2
}

const smallest = (by: number) => SIZE.smallestNote * Math.min(1, by)

/**
 * Every open question, from one box to the next. The letters get smaller when there are many, and the last line counts
 * those that have no place.
 */
export function notesMarks(notes: readonly string[], boxes: readonly Box[], { by, font }: Letters): Mark[] {
  const [first] = boxes
  if (notes.length === 0 || !first) return []
  const width = first.maxX - first.minX
  const roomIn = ({ minY, maxY }: Box) => maxY - minY - headingOf(by)
  const rows = (size: number) => notes.map((note) => wrap(note, size, width - 3, { font }))
  /** How many questions have a place, with room for the line that counts the others. */
  const placed = (list: string[][], size: number, kept: number) => {
    let [count, box, left] = [0, 0, roomIn(first)]
    const boxOfNote: number[] = []
    while (count < list.length) {
      const high = list[count]!.length * size * LINE + size * 0.6
      const spare = box === boxes.length - 1 ? kept : 0
      if (high <= left - spare) {
        left -= high
        boxOfNote[count++] = box
      } else if (box < boxes.length - 1) {
        box += 1
        left = roomIn(boxes[box]!)
      } else break
    }
    return boxOfNote
  }
  let size = SIZE.note * by
  while (size > smallest(by) && placed(rows(size), size, 0).length < notes.length) size -= 0.1
  const list = rows(size)
  const all = placed(list, size, 0)
  const shown = all.length === notes.length ? all : placed(list, size, size * 2)

  const heading = Math.min(SIZE.name * by, (SIZE.name * by * width) / textWidth(QUESTIONS, SIZE.name * by, { strong: true, font }))
  const marks: Mark[] = [words('incomplete', [first.minX, first.maxY - SIZE.name * by], QUESTIONS, heading, { align: 'left', strong: true, font })]
  const top = ({ maxY }: Box) => maxY - SIZE.name * by - 2.5
  let y = top(first)
  shown.forEach((box, i) => {
    const { minX } = boxes[box]!
    if (box !== (shown[i - 1] ?? 0)) y = top(boxes[box]!)
    y -= size * 0.6
    list[i]!.forEach((row, k) => {
      y -= size * LINE
      if (k === 0) marks.push(words('incomplete', [minX, y], '·', size, { align: 'left', strong: true, font }))
      marks.push(words('incomplete', [minX + 3, y], row, size, { align: 'left', font }))
    })
  })
  const others = notes.length - shown.length
  if (others > 0) {
    const last = boxes.at(-1)!
    if ((shown.at(-1) ?? 0) !== boxes.length - 1) y = top(last)
    marks.push(words('incomplete', [last.minX + 3, y - size * 1.85], others > 1 ? `… et ${others} autres points, à lire dans l'application.` : "… et un autre point, à lire dans l'application.", size, { align: 'left', strong: true, font }))
  }
  return marks
}

/** Four equal parts, as long as a round number of metres allows. */
export function scaleBar(scale: number, [x, y]: Spot, width: number, { by, font }: Letters): Mark[] {
  const parts = 4
  const mm = 1000 / scale
  const unit = [50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1].find((metres) => metres * mm * parts <= width - 3) ?? 0.1
  const [step, high, size] = [unit * mm, 1.6, SIZE.caption * by]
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
