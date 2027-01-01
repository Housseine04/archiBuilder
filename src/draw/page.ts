import type { Project } from '../core/types'
import { known } from '../core/values'
import { bandBlock, columnBlock, cornerBlock, PAD, type Block, type Laid } from './block'
import type { Letters } from './block-parts'
import { lookOf } from './look'
import { summaryOf } from './notes'
import { missingForSheets } from './missing'
import { line, moved, type Box } from './paper'
import { countProposed } from './project'
import { atScale, usualTexts, withUsualTexts } from './remake'
import { AIR, FORMATS, middleOf, sizesOf, space, TURNS, type Format, type Place, type Turn } from './sheets'
import { printable } from './text'
import type { Drawing, Mark, Note, NotYet, Page, PicturePage, Spot, TooLarge } from './types'

/** Scales that an architect would choose, and that the settings of the project offer. */
const SCALES = [20, 50, 100, 200, 250, 500]

/** A drawing on its sheet, with the title block and everything that the project says about its sheets. The sheet stands upright when the drawing only fits that way. */
export function pageOf(project: Project, drawing: Drawing): Page | NotYet | TooLarge {
  const { sheetFormat, style } = project.settings
  const refused = (missing: string[]): NotYet => ({ id: drawing.id, title: drawing.title, missing })
  const missing = missingForSheets(project.settings)
  if (!sheetFormat || missing.length > 0) return refused(missing)
  const subject = subjectOf(drawing)
  for (const turn of TURNS) {
    const sheet = sheetOf(project, subject, sheetFormat, turn)
    const middle = sheet.middleFor(drawing.width, drawing.height)
    if (!middle) continue
    const place: Spot = [middle[0] - drawing.width / 2, middle[1] - drawing.height / 2]
    const { marks, ...page } = sheet.page
    return { ...page, marks: [...printed(drawing.marks, place), ...marks] }
  }
  const { title, width, height, marks } = drawing
  const page: Page = { title, width: width + 2 * AIR, height: height + 2 * AIR, marks: printed(marks, [AIR, AIR]), lines: lookOf(style).lines }
  return { ...refused([tooLarge(project, sheetFormat, drawing)]), tooLarge: { format: sheetFormat, page } }
}

const printed = (marks: readonly Mark[], place: Spot): Mark[] =>
  moved(marks, place).map((mark) => (mark.kind === 'text' ? { ...mark, text: printable(mark.text).text } : mark))

/** A 3D view, or what `caption` names, on a sheet like those of the drawings. `width` and `height` only give its proportions. Null while `missingForSheets` is not empty. */
export function picturePage(project: Project, { title, notes, caption, jpeg, width, height }: { title: string; notes: string[]; caption?: string; jpeg: Uint8Array; width: number; height: number }): PicturePage | null {
  const { sheetFormat, titleBlock, style } = project.settings
  if (!sheetFormat || !titleBlock) return null
  const place = style?.block?.place
  const sizeOn = (turn: Turn) => {
    const [across, up] = space(sheetFormat, place, turn)
    return Math.min(across / width, up / height)
  }
  // Only what is higher than wide stands upright, and only when it gets larger.
  const turn: Turn = height > width && sizeOn('upright') > sizeOn('lying') ? 'upright' : 'lying'
  const [size, [x, y]] = [sizeOn(turn), middleOf(sheetFormat, place ?? 'right', turn)]
  const subject: Subject = { title, notes: [...notes.map(asNote), ...(style?.presentation ? [proposedIn(project)] : [])], ...(caption !== undefined && { caption }), marks: [], scale: null, hasNorth: false }
  const picture = { jpeg, at: [x - (width * size) / 2, y - (height * size) / 2] as Spot, width: width * size, height: height * size }
  return { ...sheetOf(project, subject, sheetFormat, turn).page, picture }
}

/** What the title block says about a drawing. A picture has no scale. */
interface Subject {
  title: string
  notes: readonly Note[]
  /** Only to find the letters that cannot be printed. */
  marks: readonly Mark[]
  scale: number | null
  /** Instead of a scale. */
  caption?: string
  hasNorth: boolean
}

const subjectOf = ({ printed, notes, ...drawing }: Drawing): Subject =>
  ({ ...drawing, notes: printed ?? notes.map(asNote), hasNorth: drawing.id === 'roof-plan' || drawing.id.startsWith('plan:') })

const asNote = (text: string): Note => ({ text, about: 'open', count: 1 })

/** Only counted: a picture shows the whole building. */
const proposedIn = (project: Project): Note =>
  ({ text: '', about: 'proposed', count: countProposed(project, Object.values(project.elements), Object.keys(project.levels)) })

interface Sheet {
  /** The frame and the title block. */
  page: Page
  /** Where the middle of a drawing goes. Null when the sheet is too small for it. */
  middleFor(width: number, height: number): Spot | null
}

function sheetOf(project: Project, subject: Subject, format: Format, turn: Turn): Sheet {
  const { settings: { style, titleBlock } } = project
  const { font, texts, lines } = lookOf(style)
  const { width, height, column, band, margin } = sizesOf(format, turn)
  const place: Place = style?.block?.place ?? 'right'
  const frame = line('frame', [[margin, margin], [width - margin, margin], [width - margin, height - margin], [margin, height - margin]], true)
  const letters: Letters = { by: texts, font }
  const block = blockOf(project, subject, format)
  const page = (edge: Spot[], { marks, logo }: Laid): Page => ({
    title: `${titleBlock?.project} - ${subject.title}`, width, height,
    marks: [frame, line('frame', edge), ...marks],
    ...(lines !== 1 && { lines }), ...(logo && { logo }),
  })
  const within = (most: Spot, middle: Spot) => (across: number, up: number) => (across <= most[0] + 1e-6 && up <= most[1] + 1e-6 ? middle : null)
  const normal = within(space(format, place, turn), middleOf(format, place, turn))

  if (place === 'bottom') {
    const top = margin + band
    return { page: page([[margin, top], [width - margin, top]], bandBlock(block, { minX: margin, maxX: width - margin, minY: margin, maxY: top }, letters)), middleFor: normal }
  }
  const [left, right] = [width - margin - column, width - margin]
  const box: Box = { minX: left + PAD, maxX: right - PAD, minY: margin + PAD, maxY: height - margin - PAD }
  if (place === 'right') return { page: page([[left, margin], [left, height - margin]], columnBlock(block, box, letters)), middleFor: normal }

  const laid = cornerBlock(block, box, letters)
  const down = height - 2 * margin - 2 * PAD - laid.height
  const top = margin + laid.height + 2 * PAD
  const corner: Laid = { marks: moved(laid.marks, [0, -down]), ...(laid.logo && { logo: { ...laid.logo, at: [laid.logo.at[0], laid.logo.at[1] - down] } }) }
  return {
    page: page([[left, margin], [left, top], [right, top]], corner),
    // In the middle of the sheet when the block leaves it free, or else moved away from it as little as possible.
    middleFor(across, up) {
      const [spareX, spareY] = [width - 2 * (margin + AIR) - across, height - 2 * (margin + AIR) - up]
      if (spareX < -1e-6 || spareY < -1e-6) return null
      const [besideBlock, aboveBlock] = [(width + across) / 2 - (left - AIR), top + AIR - (height - up) / 2]
      if (besideBlock <= 0 || aboveBlock <= 0) return [width / 2, height / 2]
      const ways: Spot[] = [
        ...(besideBlock <= spareX / 2 + 1e-6 ? [[width / 2 - besideBlock, height / 2] as const] : []),
        ...(aboveBlock <= spareY / 2 + 1e-6 ? [[width / 2, height / 2 + aboveBlock] as const] : []),
      ]
      return ways.sort((a, b) => Math.hypot(a[0] - width / 2, a[1] - height / 2) - Math.hypot(b[0] - width / 2, b[1] - height / 2))[0] ?? null
    },
  }
}

function blockOf({ settings }: Project, subject: Subject, format: Format): Block {
  const { style: { block, hides = [], presentation } = {}, titleBlock, north } = settings
  const cropped = new Set<string>()
  const print = (text: string) => {
    const printed = printable(text)
    if (!printed.isComplete) cropped.add(printed.text)
    return printed.text
  }
  for (const mark of subject.marks) if (mark.kind === 'text') print(mark.text)
  const named = (list: ReadonlyArray<{ label: string; text: string }>) => list.filter(({ text }) => text.trim()).map(({ label, text }) => ({ label: print(label), text: print(text) }))
  const project = print(titleBlock?.project ?? '')
  const people = named([{ label: 'Client', text: titleBlock?.client ?? '' }, { label: 'Auteur', text: titleBlock?.author ?? '' }])
  const lines = named(block?.lines ?? [])
  const title = print(subject.title)
  const towards = subject.hasNorth && !hides.includes('north') ? known(north) ?? null : null
  const open = [...subject.notes, ...(subject.hasNorth && !hides.includes('north') && towards === null ? [asNote('Quelle est la direction du nord ?')] : [])]
  const notes = (presentation ? summaryOf(open) : open).map((note) => ({ ...note, text: print(note.text) }))
  if (cropped.size > 0) notes.push({ ...asNote(`Un « ? » remplace une lettre qui ne s'imprime pas : ${[...cropped].map((text) => `« ${text} »`).join(', ')}.`), ...(presentation && { about: 'summary' }) })
  return {
    project, people, lines, title, notes, north: towards,
    logo: block?.logo ? { address: block.logo, ratio: ratioOf(block.logo) } : null,
    subtitle: subject.scale === null ? `${subject.caption ?? 'Vue 3D'} · ${format}` : `Échelle 1:${subject.scale} · ${format}`,
    bar: hides.includes('scale-bar') ? null : subject.scale,
  }
}

/** Width of a PNG for a height of 1. Both sizes stand at the same place at the start of every PNG. */
function ratioOf(address: string): number {
  const start = address.indexOf(',') + 1
  const bytes = atob(address.slice(start, start + 32))
  const size = (at: number) => [0, 1, 2, 3].reduce((total, i) => total * 256 + bytes.charCodeAt(at + i), 0)
  return size(16) / size(20) || 1
}

/** Says which size of texts, format or scale would do. */
function tooLarge(project: Project, format: Format, drawing: Drawing): string {
  const { title, scale, width, height } = drawing
  const { settings } = project
  const hasPlace = (other: Format, one: Drawing, from = project) => TURNS.some((turn) => sheetOf(from, subjectOf(one), other, turn).middleFor(one.width, one.height) !== null)
  const smallestFor = (one: Drawing) => FORMATS.find((other) => hasPlace(other, one))
  const nextFormat = smallestFor(drawing)
  // The drawing is made again: dimensions and texts keep their size on paper, and the rows of dimensions change.
  let both: string | undefined
  let nextScale: number | undefined
  for (const one of SCALES.filter((smaller) => smaller > scale)) {
    const other = atScale(drawing, one)
    if (!other) continue
    if (hasPlace(format, other)) {
      nextScale = one
      break
    }
    const larger = smallestFor(other)
    if (larger) both ??= `l'échelle 1:${one} et le format ${larger}`
  }
  const usual = (settings.style?.texts ?? 1) > 1 ? withUsualTexts(drawing) : null
  const isTexts = usual !== null && hasPlace(format, usual, { ...project, settings: { ...settings, ...usualTexts(settings) } })
  const advice = [...(isTexts ? ['des textes plus petits'] : []), ...(nextFormat ? [`le format ${nextFormat}`] : []), ...(nextScale ? [`l'échelle 1:${nextScale}`] : [])]
  const [lying, upright] = TURNS.map((turn) => space(format, settings.style?.block?.place, turn).map(Math.floor).join(' × '))
  return `Le dessin « ${title} » mesure ${Math.ceil(width)} × ${Math.ceil(height)} mm à l'échelle 1:${scale}, mais une feuille ${format} laisse ${lying} mm, ou ${upright} mm en portrait. ${
    advice.length > 0 ? `Choisissez ${[advice.slice(0, -1).join(', '), advice.at(-1)].filter(Boolean).join(' ou ')}.` : both ? `Choisissez ${both}.` : 'Choisissez une échelle plus petite et un format plus grand.'}`
}
