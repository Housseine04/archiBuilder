import { gap } from '../../plane'
import { snap, snapMarks, type Snap } from '../../snap'
import type { Touch } from '../../types'
import { ghostsOf } from '../ghost'
import { NO_PLOT, partFrom } from '../new-parts'
import { partOf } from '../parts'
import { PLOT, type MakeLandTool } from '../types'
import { figuresAfter, giveFigure } from './figures'

/** A place whose height is known: one touch, then its height. */
export const pointTool: MakeLandTool = (bench) => {
  let hand: Touch | null = null
  let isDown = false

  const hasPlot = () => partOf(bench.scene().project, PLOT) !== undefined
  const held = (): Snap | null => (hand && hasPlot() ? snap(bench.scene(), hand, { hasFaces: true }) : null)
  /** A point that is there already is chosen, and not made again. */
  const there = (at: Snap['at']) => bench.scene().project.settings.ground?.marks.find((mark) => mark.kind === 'point' && gap(mark.at, at) < 1e-3)

  return {
    view() {
      const next = held()
      const entries = isDown ? [] : figuresAfter(bench, 'point')
      return {
        isDrawing: false, entries,
        overlay: next ? [...(there(next.at) ? [] : ghostsOf(bench.scene(), { id: 'new', kind: 'point', at: next.at, height: { above: 'zero', value: { status: 'unknown' } } })), ...snapMarks(next)] : [],
        hint: !hasPlot() ? NO_PLOT : entries.length > 0 ? 'Donnez la hauteur de ce point, ou touchez le suivant.' : 'Touchez un endroit dont vous connaissez la hauteur.',
      }
    },
    hover(touch) {
      hand = touch
    },
    down(touch) {
      hand = touch
      isDown = true
    },
    move(touch) {
      hand = touch
    },
    up(touch) {
      hand = touch
      const next = held()
      const wasDown = isDown
      isDown = false
      if (!wasDown) return
      if (!next) return bench.refuse(NO_PLOT)
      const before = there(next.at)
      if (before) return bench.select(before.id)
      const made = partFrom(bench, 'point', bench.id('mark'), { points: [next.at] })
      if ('problem' in made) bench.refuse(made.problem)
      else bench.put('Ajouter un point du terrain', made)
    },
    abandon() {
      hand = null
      isDown = false
    },
    type: (field, value) => giveFigure(bench, field, value),
    finish: () => bench.select(null),
    back() {
      if (!bench.selected()) return false
      bench.select(null)
      return true
    },
    changed() {},
  }
}
