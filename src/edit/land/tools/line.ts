import type { Path } from '../../../core/types'
import { gap } from '../../plane'
import { createTrace } from '../../trace'
import { ghostsOf } from '../ghost'
import { SHORTEST } from '../limits'
import { NO_HOLD, NO_PLOT, partFrom } from '../new-parts'
import { partOf } from '../parts'
import { PLOT, type LandBench, type MakeLandTool } from '../types'
import { figuresAfter, giveFigure } from './figures'

type Kind = 'line' | 'ramp'

const WORDS: Record<Kind, { label: string; start: string; short: string }> = {
  line: { label: 'Tracer une ligne du terrain', start: 'Suivez une ligne de même hauteur, ou le haut et le bas d\'un talus : touchez ses points un à un.', short: 'Cette ligne est trop courte.' },
  ramp: { label: 'Creuser une rampe', start: 'Tracez le milieu de la rampe, de son départ à son arrivée.', short: 'Cette rampe est trop courte.' },
}

/** What is drawn along a line: one of the land, or the middle of a ramp. */
export const lineTool = (kind: Kind): MakeLandTool => (bench) => {
  const trace = createTrace(bench, { least: null, stroke: 'line', hasCurves: true })

  function keep(path: Path) {
    const length = path.points.slice(1).reduce((sum, at, i) => sum + gap(path.points[i]!, at), 0)
    const made = length < SHORTEST ? { problem: WORDS[kind].short } : partFrom(bench, kind, bench.id(kind === 'line' ? 'mark' : 'dig'), path)
    if ('problem' in made) bench.refuse(made.problem)
    else if (bench.put(WORDS[kind].label, made)) trace.clear()
  }

  function finish() {
    if (trace.points().length > 1) keep(trace.path())
    else trace.clear()
  }

  return {
    view() {
      const stroke = trace.stroke()
      const path: Path = stroke ? { points: [stroke.from.at, stroke.to.at] } : trace.pathAhead()
      const made = path.points.length > 1 && gap(path.points[0]!, path.points[1]!) >= SHORTEST ? partFrom(bench, kind, 'new', path) : null
      const ghosts = made && !('problem' in made) && kind === 'ramp' ? ghostsOf(bench.scene(), made) : []
      const { overlay, entries } = trace.view()
      const count = trace.points().length
      if (count > 0 || stroke) {
        return { isDrawing: true, entries, overlay: [...ghosts, ...overlay], hint: trace.hint() ?? (count < 2 ? 'Touchez le point suivant.' : 'Touchez le point suivant, ou le dernier à nouveau pour terminer.') }
      }
      const figures = figuresAfter(bench, kind)
      return { isDrawing: false, overlay, entries: figures, hint: hintBefore(bench, kind, figures.some(({ value }) => value === null)) }
    },
    hover: trace.hover,
    down: trace.down,
    move: trace.move,
    up(touch) {
      const given = trace.up(touch)
      if (typeof given === 'object') {
        const lack = lacks(bench, kind)
        if (lack) bench.refuse(lack)
        else keep({ points: [given.from, given.to] })
      } else if (given === 'finished') finish()
      else if (given === 'point' && trace.points().length === 1) {
        const lack = lacks(bench, kind)
        if (lack) {
          trace.clear()
          bench.refuse(lack)
        } else bench.select(null)
      }
    },
    abandon: trace.abandon,
    type: (field, value) => (trace.points().length === 0 && !trace.stroke() ? giveFigure(bench, field, value) : trace.type(field, value)),
    finish,
    back: trace.back,
    changed() {},
  }
}

function lacks(bench: LandBench, kind: Kind): string | undefined {
  if (!partOf(bench.scene().project, PLOT)) return NO_PLOT
  return kind === 'ramp' && bench.choices().hold === null ? NO_HOLD : undefined
}

const hintBefore = (bench: LandBench, kind: Kind, isAsking: boolean): string =>
  (isAsking ? (kind === 'line' ? 'Donnez la hauteur de cette ligne, ou tracez la suivante.' : 'Donnez la largeur et les deux hauteurs de la rampe.') : lacks(bench, kind) ?? WORDS[kind].start)
