import type { Id, Project } from '../../core/types'
import { planDrawing, type Mark, type Spot } from '../../draw'
import type { StoreyMap } from './messages'

/** The map is a plan at one millimetre for a metre, cut where doors and windows are seen. This is a choice of display. */
const SCALE = 1000
const CUT = 1.2

/** Shows where the visitor is, even before the architect has chosen how the drawings are made. */
export function storeyMap(project: Project, storey: Id): StoreyMap | null {
  const { settings } = project
  const drawing = planDrawing({ ...project, settings: { ...settings, style: undefined, planCut: CUT, scales: { ...settings.scales, plan: SCALE } } }, storey)
  if ('missing' in drawing) return null
  // Names and dimensions take no place on the map. Their small strokes are the only open lines with the pen of an edge.
  const marks = drawing.marks.filter((mark) => ['cut-fill', 'opening', 'far-edge', 'incomplete'].includes(mark.ink) || (mark.kind === 'line' && mark.ink === 'edge' && mark.closed))
  const spots = marks.flatMap((mark) => (mark.kind === 'line' ? mark.points : mark.kind === 'area' ? mark.rings.flat() : []))
  if (spots.length === 0) return null
  const [left, right] = [Math.min(...spots.map(([x]) => x)), Math.max(...spots.map(([x]) => x))]
  const [low, high] = [Math.min(...spots.map(([, y]) => y)), Math.max(...spots.map(([, y]) => y))]
  const place = ([x, y]: Spot) => `${(x - left).toFixed(3)} ${(high - y).toFixed(3)}`
  const path = (points: readonly Spot[], closed: boolean) => `M${points.map(place).join('L')}${closed ? 'Z' : ''}`
  const lineOf = (mark: Mark) => (mark.kind === 'line' ? path(mark.points, mark.closed) : '')
  return {
    width: right - left,
    height: high - low,
    origin: [drawing.origin[0] - left, high - drawing.origin[1]],
    solid: marks.flatMap((mark) => (mark.kind === 'area' && mark.ink === 'cut-fill' ? mark.rings.map((ring) => path(ring, true)) : [])).join(''),
    lines: marks.map(lineOf).join(''),
  }
}
