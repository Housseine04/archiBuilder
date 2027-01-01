import { crossesItself } from '../../../core/geometry'
import { flatten } from '../../../core/path'
import type { Path, Point } from '../../../core/types'
import { polygonOf } from '../../../plan/rings'
import { ghost, measure } from '../../ghost'
import { JOINED } from '../../limits'
import { dot, from as going, gap, minus } from '../../plane'
import { snapMarks } from '../../snap'
import { createTrace, rectangle } from '../../trace'
import { ghostsOf } from '../ghost'
import { NO_HOLD, NO_PLOT, partFrom } from '../new-parts'
import { partOf } from '../parts'
import { PLOT, type LandBench, type LandPart, type MakeLandTool } from '../types'
import { figuresAfter, giveFigure } from './figures'

type Kind = 'plot' | 'flat' | 'well'

const WORDS: Record<Kind, { it: string; label: string; start: string }> = {
  plot: { it: 'la limite du terrain', label: 'Tracer la limite du terrain', start: 'Touchez les angles du terrain un à un, ou glissez pour tracer un rectangle.' },
  flat: { it: 'la zone plate', label: 'Tracer une zone plate', start: "Entourez ce qui est plat, comme une terrasse ou une cour : touchez ses angles, ou glissez d'un angle à l'autre." },
  well: { it: 'la cour', label: 'Creuser une cour', start: "Entourez le fond, entre les murs : touchez ses angles, ou glissez d'un angle à l'autre." },
}

const CROSSED = 'Ce contour se croise lui-même.'
const TOO_FLAT = "Ce contour n'entoure aucune surface."

/** What is drawn by its outline: point by point, or a rectangle in one stroke. */
export const outlineTool = (kind: Kind): MakeLandTool => (bench) => {
  const trace = createTrace(bench, { least: 3, stroke: 'box', hasCurves: true })
  /** Typed sides of the rectangle under the hand. */
  let typed: { width?: number; depth?: number } = {}

  function box(): Point[] | null {
    const stroke = trace.stroke()
    if (!stroke) return null
    const { axes: [x, y] } = bench.scene()
    const way = minus(stroke.to.at, stroke.from.at)
    const held = (value: number, size: number | undefined) => (size === undefined ? value : size * (Math.sign(value) || 1))
    return rectangle(stroke.from.at, going(going(stroke.from.at, x, held(dot(way, x), typed.width)), y, held(dot(way, y), typed.depth)), [x, y])
  }

  function make(outline: Path, id: string): LandPart | { problem: string } {
    const points = flatten(outline, true)
    if (points.length > 3 && crossesItself({ points })) return { problem: CROSSED }
    if (!polygonOf(outline) || outline.points.some((at, i) => gap(at, outline.points[(i + 1) % outline.points.length]!) <= JOINED)) return { problem: TOO_FLAT }
    return partFrom(bench, kind, id, outline)
  }

  function keep(outline: Path) {
    typed = {}
    const made = make(outline, bench.id(kind === 'flat' ? 'mark' : 'dig'))
    if ('problem' in made) bench.refuse(made.problem)
    else if (bench.put(WORDS[kind].label, made)) trace.clear()
  }

  function finish() {
    const path = trace.path()
    if (path.points.length >= 3 || (path.points.length === 2 && path.bulges)) keep(path)
    else trace.clear()
  }

  return {
    view() {
      const rect = box()
      const ahead: Path = rect ? { points: rect } : trace.pathAhead()
      const made = ahead.points.length > 2 || (ahead.points.length === 2 && ahead.bulges) ? make(ahead, 'new') : null
      const problem = made && 'problem' in made ? made.problem : undefined
      const ghosts = !made ? [] : 'problem' in made ? [ghost([flatten(ahead, true)], true)] : ghostsOf(bench.scene(), made)
      if (rect) {
        const [a, b, c] = rect as [Point, Point, Point]
        return {
          isDrawing: true, refusal: problem, hint: `Relâchez pour tracer ${WORDS[kind].it}.`,
          overlay: [...ghosts, measure(a, b, 'width'), measure(b, c, 'depth'), ...snapMarks(trace.stroke()!.to)],
          entries: [{ field: 'width', label: 'Largeur', unit: 'm', value: gap(a, b) }, { field: 'depth', label: 'Profondeur', unit: 'm', value: gap(b, c) }],
        }
      }
      const { overlay, entries } = trace.view()
      const count = trace.points().length
      if (count > 0) return { isDrawing: true, entries, overlay: [...ghosts, ...overlay], refusal: problem === TOO_FLAT ? undefined : problem, hint: trace.hint() ?? hintWhile(count) }
      const figures = figuresAfter(bench, kind)
      return { isDrawing: false, overlay, entries: figures, hint: hintBefore(bench, kind, figures.some(({ value }) => value === null)) }
    },
    hover: trace.hover,
    down: trace.down,
    move: trace.move,
    up(touch) {
      const rect = box()
      const given = trace.up(touch)
      if (typeof given === 'object') {
        if (rect) keep({ points: rect })
      } else if (given === 'closed') keep(trace.path())
      else if (given === 'finished') finish()
      else if (given === 'point' && trace.points().length === 1) {
        const lack = lacks(bench, kind)
        if (lack) {
          trace.clear()
          bench.refuse(lack)
        } else bench.select(null)
      }
    },
    abandon() {
      typed = {}
      trace.abandon()
    },
    type(field, value) {
      if (trace.points().length === 0 && !trace.stroke()) return giveFigure(bench, field, value)
      if (field !== 'width' && field !== 'depth') return trace.type(field, value)
      if (value <= JOINED) return 'Il faut une longueur supérieure à zéro.'
      typed = { ...typed, [field]: value }
      if (typed.width === undefined || typed.depth === undefined) return null
      const rect = box()
      trace.abandon()
      if (rect) keep({ points: rect })
      return null
    },
    finish,
    back: trace.back,
    changed() {},
  }
}

const hintWhile = (count: number) => `Touchez l'angle suivant${count < 3 ? '' : ', ou le premier pour fermer le contour'}.${count < 2 ? '' : " Tirez le milieu d'un côté pour le courber."}`

function lacks(bench: LandBench, kind: Kind): string | undefined {
  if (kind === 'plot') return undefined
  if (!partOf(bench.scene().project, PLOT)) return NO_PLOT
  return kind === 'well' && bench.choices().hold === null ? NO_HOLD : undefined
}

function hintBefore(bench: LandBench, kind: Kind, isAsking: boolean): string {
  if (isAsking) return kind === 'well' ? 'Donnez la hauteur du fond, ou tracez une autre cour.' : 'Donnez la hauteur de cette zone, ou tracez la suivante.'
  if (kind === 'plot' && partOf(bench.scene().project, PLOT)) return 'Un nouveau tracé remplacera la limite du terrain. Pour en corriger un angle, prenez la sélection.'
  return lacks(bench, kind) ?? WORDS[kind].start
}
