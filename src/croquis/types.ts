import type { CroquisAnchor, CroquisHand, CroquisId, Id } from '../core/types'
import type { Spot } from '../draw/types'
import type { Box } from '../plan/polygon'

/**
 * The six conception croquis, drawn from the model. Everything is in millimetres on a field as large as the place that an
 * A3 sheet leaves beside its title block. On another format the whole croquis is made larger or smaller, pen included.
 */

/** What the hand leaves on the paper. The order is the order of drawing. */
export type Trace =
  /** Filled with the even-odd rule. `isRound`: the outline is a curve led by its points. */
  | { kind: 'fill'; rings: Spot[][]; colour: string; opacity: number; isRound?: boolean }
  /** A curve led by its points. `grain` are the lengths of pencil and of paper that take turns along it. */
  | { kind: 'line'; points: Spot[]; width: number; colour: string; opacity: number; grain?: readonly number[]; end: 'round' | 'flat' }

/** A hand without anything left to choose. */
export type Hand = Required<CroquisHand>

/** A place of the paper on which a note can hang. */
export interface Target {
  on: CroquisAnchor
  spot: Spot
}

/** Something written on a croquis, where it stands now. */
export interface PlacedNote {
  /** Of the note of the architect in `croquis.notes`, or of the fact in `croquis.facts`. */
  id: Id
  kind: 'fact' | 'text' | 'strokes'
  /** Empty for strokes. */
  text: string
  box: Box
  /** What `away` is counted from: the place that the note is about, or a corner of the field for a note about the whole croquis. */
  from: Spot
  isAnchored: boolean
  /** The line that leads to what it is about, and what is written. */
  leader: Trace[]
  written: Trace[]
  /** For a fact that was rewritten: what the model says now, when it is no longer what it said then. */
  changed?: string
}

/** What was written about something that is not on the croquis any more, with the reason in French. Nothing is thrown away. */
export interface NoteAside {
  id: Id
  kind: PlacedNote['kind']
  text: string
  reason: string
}

export interface Croquis {
  id: CroquisId
  title: string
  width: number
  height: number
  /** Without the notes, which are drawn over it. */
  drawing: Trace[]
  notes: PlacedNote[]
  /** Facts that the architect has hidden, with what they say. */
  hidden: { id: Id; text: string }[]
  aside: NoteAside[]
  /** Where a new note can hang. */
  targets: Target[]
  /** In French: what is left out because the project does not say it. Printed beside the croquis. */
  missing: string[]
  /** The direction of sight in plan, in degrees from +x, for a view that can be turned. */
  towards?: number
}
