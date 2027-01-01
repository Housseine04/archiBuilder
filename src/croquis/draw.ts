import type { CroquisId } from '../core/types'
import { farFromTheRest } from '../plan/apart'
import { angleSketch } from './angle'
import { facadesSketch } from './facades'
import { heading } from './figures'
import { writeNotes } from './notes'
import { plansSketch } from './plans'
import { sectionSketch } from './section'
import { siteSketch } from './site'
import { FIELD, type Sketch } from './sketch'
import type { Subject } from './subject'
import { TITLES } from './titles'
import type { Croquis, Trace } from './types'
import { volumeSketch } from './volume'

const SKETCHES: Record<CroquisId, (subject: Subject) => Sketch> = {
  angle: angleSketch, site: siteSketch, volume: volumeSketch, section: sectionSketch, plans: plansSketch, facades: facadesSketch,
}

/** In metres. Something alone at this distance leaves a house less than a tenth of the width of a croquis. */
const FAR = 100

/** One of the six with its title, without what is written on it. */
export function sketchOf(subject: Subject, id: CroquisId): Sketch {
  const sketch = SKETCHES[id](subject)
  sketch.pad.from([0, 0])
  heading(sketch.pad, TITLES[id], [11, FIELD.height - 13], 7)
  const far = farFromTheRest(subject.project, FAR)
  return far ? { ...sketch, missing: [...sketch.missing, `Croquis très petit : vérifiez ${far}.`] } : sketch
}

/** The same sketch can be written on again and again: a note that moves does not draw the building again. */
export function annotated(subject: Subject, id: CroquisId, sketch: Sketch): Croquis {
  const { pad, targets, missing, towards } = sketch
  return { id, title: TITLES[id], ...FIELD, drawing: pad.traces, targets, missing, ...(towards !== undefined && { towards }), ...writeNotes(subject, id, sketch) }
}

/** The same project always gives the same croquis. */
export const drawCroquis = (subject: Subject, id: CroquisId): Croquis => annotated(subject, id, sketchOf(subject, id))

export const tracesOf = ({ drawing, notes }: Croquis): Trace[] => [...drawing, ...notes.flatMap(({ leader, written }) => [...leader, ...written])]
