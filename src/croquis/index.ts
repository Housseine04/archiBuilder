import type { CroquisId } from '../core/types'
import { angleSketch } from './angle'
import { heading } from './figures'
import { writeNotes } from './notes'
import { plansSketch } from './plans'
import { sectionSketch } from './section'
import { siteSketch } from './site'
import { FIELD, type Sketch } from './sketch'
import { volumeSketch } from './volume'
import type { Subject } from './subject'
import type { Croquis } from './types'

export type { Croquis, NoteAside, PlacedNote, Target, Trace } from './types'
export { subjectOf, type Neighbour, type Subject } from './subject'
export { tracesSvg } from './svg'

const SKETCHES: Record<string, (subject: Subject) => Sketch> = {
  angle: angleSketch, site: siteSketch, volume: volumeSketch, section: sectionSketch, plans: plansSketch,
}

/** One of the six, with its notes. The same project always gives the same drawing. */
export function drawCroquis(subject: Subject, id: CroquisId): Croquis {
  const sketch = SKETCHES[id]!(subject)
  const { pad, title, targets, missing } = sketch
  pad.from([0, 0])
  heading(pad, title, [11, FIELD.height - 13], 7)
  const written = writeNotes(subject, id, sketch)
  return { id, title, ...FIELD, traces: pad.traces, targets, missing, ...written }
}
