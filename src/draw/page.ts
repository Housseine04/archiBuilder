import type { Project, Settings } from '../core/types'
import { known } from '../core/values'
import { line, moved, words, type Box } from './paper'
import { atScale } from './remake'
import { printable, sizeWithin, wrap } from './text'
import type { Drawing, Ink, Mark, NotYet, Page, PicturePage, Spot } from './types'

type Format = NonNullable<Settings['sheetFormat']>

/** Landscape sheets in millimetres, with the width of the column that holds the title block. From the smallest to the largest. */
const SHEETS: Record<Format, { width: number; height: number; column: number; margin: number }> = {
  A4: { width: 297, height: 210, column: 60, margin: 7 },
  A3: { width: 420, height: 297, column: 78, margin: 8 },
  A2: { width: 594, height: 420, column: 96, margin: 10 },
  A1: { width: 841, height: 594, column: 110, margin: 10 },
  A0: { width: 1189, height: 841, column: 120, margin: 12 },
}
/** Scales that an architect would choose, and that the settings of the project offer. */
const SCALES = [20, 50, 100, 200, 250, 500]
/** White space around a drawing and in the column, in millimetres. */
const AIR = 5
const PAD = 6
/** From one line of a text to the next, as a part of its size. */
const LINE = 1.25
const SIZE = { project: 5.6, name: 3.4, caption: 2.3, title: 6.4, scale: 4, note: 2.6, smallestNote: 1.8 }

/** A drawing on its sheet, with the title block and everything that the project says about its sheets. */
export function pageOf(project: Project, drawing: Drawing): Page | NotYet {
  const { sheetFormat, titleBlock } = project.settings
  const refused = (missing: string[]): NotYet => ({ id: drawing.id, title: drawing.title, missing })
  if (!sheetFormat || !titleBlock) return refused(missingForSheets(project.settings))
  if (!hasPlace(sheetFormat, drawing.width, drawing.height)) return refused([tooLarge(sheetFormat, drawing)])

  const [x, y] = middleOf(sheetFormat)
  const place: Spot = [x - drawing.width / 2, y - drawing.height / 2]
  return sheetOf(project, { ...drawing, marks: moved(drawing.marks, place), hasNorth: drawing.id.startsWith('plan:') }, sheetFormat, titleBlock)
}

/** What the project has to say about its sheets before anything is placed on one. */
export function missingForSheets({ sheetFormat, titleBlock }: Settings): string[] {
  return [
    ...(sheetFormat ? [] : ['Choisissez le format des feuilles.']),
    ...(titleBlock ? [] : ['Complétez le cartouche : projet, client et auteur.']),
  ]
}

/** A 3D view on a sheet like those of the drawings. `width` and `height` only give its proportions. Null while `missingForSheets` is not empty. */
export function picturePage(project: Project, { title, notes, jpeg, width, height }: { title: string; notes: string[]; jpeg: Uint8Array; width: number; height: number }): PicturePage | null {
  const { sheetFormat, titleBlock } = project.settings
  if (!sheetFormat || !titleBlock) return null
  const [x, y] = middleOf(sheetFormat)
  const [across, up] = space(sheetFormat)
  const size = Math.min(across / width, up / height)
  const picture = { jpeg, at: [x - (width * size) / 2, y - (height * size) / 2] as Spot, width: width * size, height: height * size }
  return { ...sheetOf(project, { title, notes, marks: [], scale: null, hasNorth: false }, sheetFormat, titleBlock), picture }
}

/** The middle of the place left for a drawing. */
function middleOf(format: Format): Spot {
  const { width, height, column } = SHEETS[format]
  return [(width - column) / 2, height / 2]
}

/** A drawing at its place, and what the column says about it. A picture has no scale. */
interface Subject {
  title: string
  notes: string[]
  marks: Mark[]
  scale: number | null
  hasNorth: boolean
}

/** The frame and the column of a page around its drawing. */
function sheetOf(project: Project, subject: Subject, format: Format, block: NonNullable<Settings['titleBlock']>): Page {
  const { width, height, column, margin } = SHEETS[format]
  const split = width - margin - column
  const box = { minX: split + PAD, maxX: width - margin - PAD, minY: margin + PAD, maxY: height - margin - PAD }
  const cropped = new Set<string>()
  const print = (text: string) => {
    const printed = printable(text)
    if (!printed.isComplete) cropped.add(printed.text)
    return printed.text
  }
  const marks = subject.marks.map((mark) => (mark.kind === 'text' ? { ...mark, text: print(mark.text) } : mark))
  const printed = { project: print(block.project), client: print(block.client), author: print(block.author) }
  const [title, notes] = [print(subject.title), subject.notes.map(print)]
  if (cropped.size > 0) notes.push(`Un « ? » remplace une lettre qui ne s'imprime pas : ${[...cropped].map((text) => `« ${text} »`).join(', ')}.`)
  return {
    title: `${block.project} - ${subject.title}`, width, height,
    marks: [
      ...marks,
      line('frame', [[margin, margin], [width - margin, margin], [width - margin, height - margin], [margin, height - margin]], true),
      line('frame', [[split, margin], [split, height - margin]]),
      ...columnMarks(project, { ...subject, title, notes }, format, printed, box),
    ],
  }
}

/** The place left for a drawing or a picture, in millimetres. */
export function space(format: Format): Spot {
  const { width, height, column, margin } = SHEETS[format]
  return [width - 2 * margin - column - 2 * AIR, height - 2 * margin - 2 * AIR]
}

function hasPlace(format: Format, width: number, height: number): boolean {
  const [across, up] = space(format)
  return width <= across + 1e-6 && height <= up + 1e-6
}

/** Says which format or scale would do. */
function tooLarge(format: Format, drawing: Drawing): string {
  const { title, scale, width, height } = drawing
  const formats = Object.keys(SHEETS) as Format[]
  const smallestFor = (one: Drawing) => formats.find((other) => hasPlace(other, one.width, one.height))
  const nextFormat = smallestFor(drawing)
  // The drawing is made again: dimensions and texts keep their size on paper, and the rows of dimensions change.
  let both: string | undefined
  let nextScale: number | undefined
  for (const one of SCALES.filter((smaller) => smaller > scale)) {
    const other = atScale(drawing, one)
    if (!other) continue
    if (hasPlace(format, other.width, other.height)) {
      nextScale = one
      break
    }
    const larger = smallestFor(other)
    if (larger) both ??= `l'échelle 1:${one} et le format ${larger}`
  }
  const advice = [...(nextFormat ? [`le format ${nextFormat}`] : []), ...(nextScale ? [`l'échelle 1:${nextScale}`] : [])]
  const [across, up] = space(format)
  return `Le dessin « ${title} » mesure ${Math.ceil(width)} × ${Math.ceil(height)} mm à l'échelle 1:${scale}, mais une feuille ${format} laisse ${Math.floor(across)} × ${Math.floor(up)} mm. ${
    advice.length > 0 ? `Choisissez ${advice.join(' ou ')}.` : both ? `Choisissez ${both}.` : 'Choisissez une échelle plus petite et un format plus grand.'}`
}

/** From top to bottom: the project, what is still open, the north and the scale bar, the name of the drawing. */
function columnMarks(project: Project, subject: Subject, format: Format, block: NonNullable<Settings['titleBlock']>, box: Box): Mark[] {
  const marks: Mark[] = []
  const width = box.maxX - box.minX
  let y = box.maxY
  const write = (ink: Ink, text: string, size: number, strong = false) => {
    const own = sizeWithin(text, size, width, strong)
    for (const row of wrap(text, own, width, strong)) {
      y -= own * 0.8
      marks.push(words(ink, [box.minX, y], row, own, { align: 'left', strong }))
      y -= own * (LINE - 0.8)
    }
  }
  const rule = () => marks.push(line('dimension', [[box.minX, y], [box.maxX, y]]))

  write('text', block.project, SIZE.project, true)
  for (const [caption, name] of [['Client', block.client], ['Auteur', block.author]] as const) {
    if (!name) continue
    y -= 3.5
    write('dimension', caption, SIZE.caption)
    y -= 0.4
    write('text', name, SIZE.name)
  }
  y -= 5
  const notesTop = y

  const titleSize = sizeWithin(subject.title, SIZE.title, width, true)
  y = box.minY + titleSize * LINE * wrap(subject.title, titleSize, width, true).length + SIZE.scale + 6
  rule()
  const titleTop = y
  y -= 4
  write('text', subject.title, SIZE.title, true)
  y -= 1.5
  write('text', subject.scale === null ? `Vue 3D · ${format}` : `Échelle 1:${subject.scale} · ${format}`, SIZE.scale)

  let bottom = titleTop + 4
  if (subject.scale !== null) {
    marks.push(...scaleBar(subject.scale, [box.minX, titleTop + 6], width))
    bottom = titleTop + 18
  }
  const notes = [...subject.notes]
  if (subject.hasNorth) {
    const north = known(project.settings.north)
    if (north === undefined) notes.push('Quelle est la direction du nord ?')
    else {
      const radius = Math.min(11, width / 5)
      marks.push(...northArrow(north, [box.minX + radius + 3, bottom + radius + 3], radius))
      bottom += 2 * radius + 10
    }
  }
  return [...marks, ...notesMarks(notes, { ...box, maxY: notesTop, minY: bottom })]
}

/** Every open question. The letters get smaller when there are many, and the last line counts those that have no place. */
function notesMarks(notes: string[], { minX, minY, maxX, maxY }: Box): Mark[] {
  if (notes.length === 0) return []
  const heading = 'À compléter ou à confirmer'
  const rows = (size: number) => notes.map((note) => wrap(note, size, maxX - minX - 3))
  let size: number = SIZE.note
  const height = (list: string[][]) => list.reduce((total, note) => total + note.length * size * LINE + size * 0.6, 0)
  const room = maxY - minY - 8
  while (size > SIZE.smallestNote && height(rows(size)) > room) size -= 0.1
  const shown = rows(size)
  while (shown.length > 0 && height(shown) + (shown.length < notes.length ? size * 2 : 0) > room) shown.pop()

  let y = maxY - SIZE.name
  const marks: Mark[] = [words('incomplete', [minX, y], heading, SIZE.name, { align: 'left', strong: true })]
  y -= 2.5
  for (const note of shown) {
    y -= size * 0.6
    note.forEach((row, i) => {
      y -= size * LINE
      if (i === 0) marks.push(words('incomplete', [minX, y], '·', size, { align: 'left', strong: true }))
      marks.push(words('incomplete', [minX + 3, y], row, size, { align: 'left' }))
    })
  }
  const others = notes.length - shown.length
  if (others > 0) marks.push(words('incomplete', [minX + 3, y - size * 1.85], others > 1 ? `… et ${others} autres points, à lire dans l'application.` : "… et un autre point, à lire dans l'application.", size, { align: 'left', strong: true }))
  return marks
}

/** Four equal parts, as long as a round number of metres allows. */
function scaleBar(scale: number, [x, y]: Spot, width: number): Mark[] {
  const parts = 4
  const mm = 1000 / scale
  const unit = [50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1].find((metres) => metres * mm * parts <= width - 3) ?? 0.1
  const [step, high] = [unit * mm, 1.6]
  return Array.from({ length: parts + 1 }, (_, i): Mark[] => {
    const at = x + i * step
    const text = `${String(Math.round(unit * i * 10) / 10).replace('.', ',')}${i === parts ? ' m' : ''}`
    return [
      ...(i < parts ? [line('frame', [[at, y], [at + step, y], [at + step, y + high], [at, y + high]], true)] : []),
      ...(i < parts && i % 2 === 0 ? [{ kind: 'area', ink: 'frame', rings: [[[at, y], [at + step, y], [at + step, y + high], [at, y + high]]] } satisfies Mark] : []),
      words('text', [at, y + high + 1.4], text, SIZE.caption, { align: i === 0 ? 'left' : 'centre' }),
    ]
  }).flat()
}

/** `north` is in degrees from the horizontal of the sheet, anticlockwise. */
function northArrow(north: number, [x, y]: Spot, radius: number): Mark[] {
  const at = (degrees: number, distance: number): Spot => {
    const angle = ((north + degrees) * Math.PI) / 180
    return [x + distance * Math.cos(angle), y + distance * Math.sin(angle)]
  }
  const [tip, back] = [at(0, radius), at(180, radius * 0.45)]
  const [left, right] = [at(145, radius), at(-145, radius)]
  const letter = at(0, radius + 3.2)
  return [
    { kind: 'arc', ink: 'dimension', centre: [x, y], radius, from: 0, to: 360 },
    { kind: 'area', ink: 'frame', rings: [[tip, left, back]] },
    line('frame', [tip, left, back, right], true),
    line('frame', [tip, back]),
    words('text', [letter[0], letter[1] - SIZE.scale * 0.36], 'N', SIZE.scale, { strong: true }),
  ]
}
