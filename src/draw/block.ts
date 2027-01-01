import { inOneRow, LINE, leastHeight, northArrow, notesMarks, READABLE, scaleBar, SIZE, sizeOf, writerIn, type Letters, type Named } from './block-parts'
import { line, type Box } from './paper'
import { sizeWithin, wrap } from './text'
import type { Logo, Mark, Note, Spot } from './types'

/** What a title block says, with letters that can be printed. */
export interface Block {
  project: string
  /** The client, the author, and the lines that the architect added. */
  people: readonly Named[]
  lines: readonly Named[]
  /** Width of the logo for a height of 1. */
  logo: { address: string; ratio: number } | null
  title: string
  /** Under the title: the scale and the format. */
  subtitle: string
  notes: readonly Note[]
  /** 50 for a scale bar at 1:50. Null: no bar. */
  bar: number | null
  /** In degrees from the horizontal of the sheet. Null: no arrow. */
  north: number | null
}

export interface Laid {
  marks: Mark[]
  logo?: Logo
}

/** White space in the title block, in millimetres. */
export const PAD = 6
const BAND_PAD = 5
const BY_LOGO = 7
/** Open questions keep at least this height, when they need it. */
const QUESTIONS = 45
/** Each try has letters a little smaller, until everything has its place. */
const SMALLER = 0.94
const SMALLEST = 0.35
/** Parts of the width of a band: who the project is for, and what the drawing is. */
const BAND = { people: 0.27, title: 0.25, bar: 0.15, lines: 0.17 }
/** A column of open questions in a band is at least this wide. */
const NOTE = 62

type Try = Laid & { fits: boolean }

/** The largest letters, up to those that are wanted, with which everything has its place. Only what has none otherwise gets too small to be read. */
function fitted(letters: Letters, lay: (letters: Letters) => Try): Laid {
  let laid: Try | undefined
  for (const least of [READABLE * Math.min(1, letters.by), 0]) {
    for (let { by } = letters; by >= SMALLEST; by *= SMALLER) {
      laid = lay({ ...letters, by, least })
      if (laid.fits) return laid
    }
  }
  return laid ?? lay(letters)
}

/** A logo at the top left of a box, and the height that it takes. */
function logoIn(logo: Block['logo'], { minX, maxY }: Pick<Box, 'minX' | 'maxY'>, [width, height]: Spot): { logo?: Logo; high: number } {
  if (!logo) return { high: 0 }
  const size = Math.min(height, width / logo.ratio)
  return { logo: { address: logo.address, at: [minX, maxY - size], width: size * logo.ratio, height: size }, high: size + BY_LOGO }
}

/** From top to bottom: the project, what is still open, the north and the scale bar, the name of the drawing. */
export const columnBlock = (block: Block, box: Box, letters: Letters): Laid => fitted(letters, (own) => {
  const { by, font } = own
  const width = box.maxX - box.minX
  const { logo, high } = logoIn(block.logo, box, [width, width * 0.28])
  const head = writerIn({ ...box, maxY: box.maxY - high }, own)
  head.write('text', block.project, SIZE.project, true)
  for (const one of block.people) head.pairs([one])
  head.pairs(block.lines)
  head.gap(5)

  const titleSize = sizeWithin(block.title, sizeOf(SIZE.title, own), width, { strong: true, font })
  const titleTop = box.minY + titleSize * LINE * wrap(block.title, titleSize, width, { strong: true, font }).length + sizeOf(SIZE.scale, own) + 6 * by
  const foot = writerIn({ ...box, maxY: titleTop }, own)
  foot.marks.push(line('dimension', [[box.minX, titleTop], [box.maxX, titleTop]]))
  foot.gap(4)
  foot.write('text', block.title, SIZE.title, true)
  foot.gap(1.5)
  foot.write('text', block.subtitle, inOneRow(block.subtitle, SIZE.scale, width, own))

  const marks = [...head.marks, ...foot.marks]
  let bottom = titleTop + 4
  if (block.bar !== null) {
    marks.push(...scaleBar(block.bar, [box.minX, titleTop + 6], width, own))
    bottom = titleTop + 15.7 + sizeOf(SIZE.caption, own)
  }
  if (block.north !== null) {
    const radius = Math.min(11, width / 5)
    marks.push(...northArrow(block.north, [box.minX + radius + 1 + 2 * by, bottom + radius + 1 + 2 * by], radius, own))
    bottom += 2 * radius + 6 + 4 * by
  }
  marks.push(...notesMarks(block.notes, [{ ...box, maxY: head.y, minY: bottom }], own))
  return { marks, ...(logo && { logo }), fits: head.y - bottom >= Math.min(QUESTIONS, leastHeight(block.notes, width, own)) }
})

/** From left to right: the project, the added lines, what is still open, the north and the scale bar, the name of the drawing. */
export const bandBlock = (block: Block, { minX, minY, maxX, maxY }: Box, letters: Letters): Laid => fitted(letters, (own) => {
  const { by } = own
  const whole = maxX - minX
  const widths = { people: whole * BAND.people, lines: block.lines.length > 0 ? whole * BAND.lines : 0, bar: block.bar !== null || block.north !== null ? whole * BAND.bar : 0, title: whole * BAND.title }
  const inside = (from: number, width: number): Box => ({ minX: from + PAD, maxX: from + width - BAND_PAD, minY: minY + BAND_PAD, maxY: maxY - BAND_PAD })
  const [lines, title] = [minX + widths.people, maxX - widths.title]
  const [notes, bar] = [lines + widths.lines, title - widths.bar]
  const marks: Mark[] = []
  const bottoms: number[] = []

  const people = inside(minX, widths.people)
  const logoWidth = block.logo ? Math.min((people.maxX - people.minX) * 0.42, (people.maxY - people.minY) * block.logo.ratio) : 0
  const { logo } = logoIn(block.logo, people, [logoWidth, people.maxY - people.minY])
  const names = writerIn({ ...people, minX: people.minX + (logo ? logo.width + BY_LOGO : 0) }, own)
  names.write('text', block.project, SIZE.project, true)
  names.pairs(block.people)
  const added = writerIn({ ...inside(lines, widths.lines), maxY: maxY - BAND_PAD + 3.5 * by }, own)
  if (block.lines.length > 0) added.pairs(block.lines)
  const named = writerIn(inside(title, widths.title), own)
  named.write('text', block.title, SIZE.title, true)
  named.gap(1.5)
  named.write('text', block.subtitle, inOneRow(block.subtitle, SIZE.scale, widths.title - PAD - BAND_PAD, own))
  for (const writer of [names, added, named]) {
    marks.push(...writer.marks)
    bottoms.push(writer.y)
  }

  const middle = inside(bar, widths.bar)
  if (block.north !== null) {
    const radius = Math.min(11, (middle.maxY - middle.minY - 12 - 4 * by) / 2)
    marks.push(...northArrow(block.north, [(middle.minX + middle.maxX) / 2, middle.maxY - radius - 1 - 2 * by], radius, own))
  }
  if (block.bar !== null) marks.push(...scaleBar(block.bar, [middle.minX, middle.minY], middle.maxX - middle.minX, own))

  const open = inside(notes, bar - notes)
  const count = Math.max(1, Math.floor((open.maxX - open.minX + PAD) / (NOTE + PAD)))
  const each = (open.maxX - open.minX - (count - 1) * PAD) / count
  marks.push(...notesMarks(block.notes, Array.from({ length: count }, (_, i) => ({ ...open, minX: open.minX + i * (each + PAD), maxX: open.minX + i * (each + PAD) + each })), own))

  const rules = [...(widths.lines > 0 ? [lines] : []), ...(block.notes.length > 0 ? [notes] : []), ...(widths.bar > 0 ? [bar] : []), title]
  marks.push(...[...new Set(rules)].map((x) => line('dimension', [[x, minY + BAND_PAD], [x, maxY - BAND_PAD]])))
  return { marks, ...(logo && { logo }), fits: Math.min(...bottoms) >= minY + BAND_PAD - 1 }
})

/** A block as high as what it says, drawn upwards from the bottom of its box. */
export function cornerBlock(block: Block, box: Box, letters: Letters): Laid & { height: number } {
  let height = 0
  const laid = fitted(letters, (own) => {
    const { by } = own
    const width = box.maxX - box.minX
    const { logo, high } = logoIn(block.logo, box, [width, width * 0.28])
    const writer = writerIn({ ...box, maxY: box.maxY - high }, own)
    writer.write('text', block.project, SIZE.project, true)
    writer.pairs([...block.people, ...block.lines])
    writer.gap(4)
    const rule = () => writer.marks.push(line('dimension', [[box.minX, writer.y], [box.maxX, writer.y]]))
    if (block.notes.length > 0) {
      const natural = leastHeight(block.notes, width, own)
      const room = Math.min(natural, QUESTIONS * 1.4)
      writer.marks.push(...notesMarks(block.notes, [{ ...box, maxY: writer.y, minY: writer.y - room }], own))
      writer.y -= room + 3
    }
    rule()
    writer.gap(4)
    writer.write('text', block.title, SIZE.title, true)
    writer.gap(1.5)
    writer.write('text', block.subtitle, inOneRow(block.subtitle, SIZE.scale, width, own))
    const radius = block.north === null ? 0 : 7.5
    const barHigh = block.bar === null ? 0 : 3 + sizeOf(SIZE.caption, own)
    if (radius > 0 || barHigh > 0) {
      writer.gap(3)
      const tall = Math.max(barHigh, radius > 0 ? 2 * radius + 2 + 4 * by : 0)
      if (block.north !== null) writer.marks.push(...northArrow(block.north, [box.maxX - radius, writer.y - tall + radius + 1], radius, own))
      if (block.bar !== null) writer.marks.push(...scaleBar(block.bar, [box.minX, writer.y - tall], width - (radius > 0 ? 2 * radius + 8 : 0), own))
      writer.y -= tall
    }
    height = box.maxY - writer.y
    return { marks: writer.marks, ...(logo && { logo }), fits: writer.y >= box.minY }
  })
  return { ...laid, height }
}
