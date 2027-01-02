import { mapsFor } from '../around/relief'
import type { CroquisId, Id, Project } from '../core/types'
import { missingForSheets, pageSvg } from '../draw'
import type { Page, Spot } from '../draw'
import type { Digger } from '../ground'
import { analyse } from '../project'
import type { Shape } from '../shapes/types'
import { annotated, sketchOf } from './draw'
import { croquisPage, type CroquisPage } from './sheet'
import type { Sketch } from './sketch'
import { toSheet } from './spots'
import { subjectOf, type Neighbour, type Subject } from './subject'
import { added, tracesSvg } from './svg'
import type { Croquis, PlacedNote } from './types'

/** A note with what is drawn of it: parts of an SVG in millimetres of the sheet, y down. */
export interface SheetNote extends Omit<PlacedNote, 'leader' | 'written'> {
  leader: string
  written: string
}

/** A croquis on its sheet, for the screen and for a file. Everything else is in millimetres of the croquis, y up. */
export interface CroquisSheet extends Pick<Croquis, 'id' | 'title' | 'hidden' | 'aside' | 'targets' | 'missing' | 'towards'> {
  /** Of the sheet, in millimetres. */
  width: number
  height: number
  /** The sheet and the drawing, without the notes. */
  svg: string
  notes: SheetNote[]
  /** The place of the croquis on the sheet: its bottom left corner, y up, and its size compared with A3. */
  at: Spot
  scale: number
  /** What the project has to say about its sheets before this one can be printed. */
  lacks: string[]
}

/** Draws the croquis of the open project, and draws again only what changed. */
export interface Studio {
  sheet(project: Project, id: CroquisId): Promise<CroquisSheet>
  /** For a PDF, alone or with the other drawings. A project that says nothing of its sheets has none. */
  page(project: Project, id: CroquisId): Page | null
}

const NONE: readonly Neighbour[] = []

/** `shapes` are those of the project that is asked for, and `dig` comes from `createDigger`. `neighbours` has to give the same list until they change. */
export function createStudio(shapes: () => ReadonlyMap<Id, Shape>, dig: Digger, neighbours: () => readonly Neighbour[] = () => NONE): Studio {
  let drawn: { key: readonly unknown[]; subject: Subject; sketches: Map<CroquisId, Sketch> } | null = null
  const made = new Map<CroquisId, { project: Project; beside: readonly Neighbour[]; relief: unknown; croquis: Croquis; page: CroquisPage }>()

  function sketched(project: Project, id: CroquisId): { subject: Subject; sketch: Sketch } {
    const key = [...seenIn(project, neighbours()), mapsFor(project)?.relief]
    if (!drawn || drawn.key.some((value, i) => value !== key[i])) drawn = { key, subject: subjectOf(project, shapes(), dig, neighbours()), sketches: new Map() }
    const sketch = drawn.sketches.get(id) ?? sketchOf(drawn.subject, id)
    drawn.sketches.set(id, sketch)
    return { sketch, subject: { ...drawn.subject, project, choices: project.settings.croquis ?? {} } }
  }

  function make(project: Project, id: CroquisId) {
    const known = made.get(id)
    const beside = neighbours()
    // The maps can be read after the project: the ground is then another one.
    const relief = mapsFor(project)?.relief
    if (known?.project === project && known.beside === beside && known.relief === relief) return known
    const { subject, sketch } = sketched(project, id)
    const croquis = annotated(subject, id, sketch)
    const one = { project, beside, relief, croquis, page: croquisPage(project, croquis, analyse(project).questions.map(({ text }) => text)) }
    made.set(id, one)
    return one
  }

  return {
    async sheet(project, id) {
      const { croquis: { title, drawing, notes, hidden, aside, targets, missing, towards }, page: { page, at, scale, lacks } } = make(project, id)
      const place = (spot: Spot) => toSheet({ at, scale, height: page.height }, spot)
      const svg = added(await pageSvg(page), tracesSvg(drawing, place, scale))
      return {
        id, title, svg, at, scale, lacks, hidden, aside, targets, missing, width: page.width, height: page.height, ...(towards !== undefined && { towards }),
        notes: notes.map(({ leader, written, ...note }) => ({ ...note, leader: tracesSvg(leader, place, scale), written: tracesSvg(written, place, scale) })),
      }
    },
    page: (project, id) => (missingForSheets(project.settings).length > 0 ? null : make(project, id).page.page),
  }
}

/** Everything that the drawing shows. What is written on it is added later. */
function seenIn({ elements, globals, levels, storeys, assemblies, sections, elevations, settings }: Project, neighbours: readonly Neighbour[]): unknown[] {
  const { notes: _notes, facts: _facts, ...look } = settings.croquis ?? {}
  const { north, location, ground, groundLevel, around, planCut, headroom, roomStep } = settings
  return [elements, globals, levels, storeys, assemblies, sections, elevations, north, location, ground, groundLevel, around?.zero, around?.credits, planCut, headroom, roomStep, neighbours, JSON.stringify(look)]
}
