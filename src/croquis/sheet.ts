import type { Project } from '../core/types'
import { missingForSheets, picturePage } from '../draw'
import type { Page, Spot } from '../draw'
import { tracesOf } from './draw'
import { paint } from './pdf'
import { FIELD } from './sketch'
import type { Croquis } from './types'

/** Around a croquis that has no sheet yet, in millimetres. */
const MARGIN = 8

/** A croquis on the sheet of the project. Everything grows with the format, pen included. */
export interface CroquisPage {
  page: Page
  /** The bottom left corner of the field on the sheet, in millimetres, and how much larger than on A3 it is. */
  at: Spot
  scale: number
  /** What the project has to say about its sheets before this one can be printed. Until then there is no title block. */
  lacks: string[]
}

/** `questions` are those that the project leaves open: a printed croquis says them too. */
export function croquisPage(project: Project, croquis: Croquis, questions: readonly string[]): CroquisPage {
  const { title, missing, width, height } = croquis
  const page = picturePage(project, { title, notes: [...missing, ...questions], caption: 'Croquis', jpeg: new Uint8Array(), width, height })
  if (!page) {
    const at: Spot = [MARGIN, MARGIN]
    return { at, scale: 1, lacks: missingForSheets(project.settings), page: { title, width: width + 2 * MARGIN, height: height + 2 * MARGIN, marks: [] } }
  }
  const { picture: { at, width: across }, ...sheet } = page
  const scale = across / FIELD.width
  return { at, scale, lacks: [], page: { ...sheet, paint: (pdf) => paint(pdf, tracesOf(croquis), at, scale) } }
}
