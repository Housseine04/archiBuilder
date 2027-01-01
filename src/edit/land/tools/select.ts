import type { Id } from '../../../core/types'
import { STILL } from '../../limits'
import { gap, nearest } from '../../plane'
import type { Overlay, Touch } from '../../types'
import { figuresOf } from '../figures'
import { contourOf, ghostsOf } from '../ghost'
import { handlesOf, movementOf, type Grab, type Moved } from '../moving'
import { thePart } from '../parts'
import { landScene, partsAt } from '../scene'
import { PLOT, type LandBench, type LandPart, type MakeLandTool } from '../types'
import { giveFigure } from './figures'

interface Stroke {
  press: Touch
  to(hand: Touch): Moved
  isOnHandle: boolean
  hasMoved: boolean
}

/** To choose a part of the land, and to move it or one of its points. */
export const selectTool: MakeLandTool = (bench) => {
  let stroke: Stroke | null = null
  let hand: Touch | null = null

  const changeNow = () => (stroke?.hasMoved && hand ? stroke.to(hand) : null)

  function grabAt(part: LandPart, touch: Touch): Grab | null {
    const near = (kind: Grab['kind']) => nearest(handlesOf(part).filter(({ grab }) => grab.kind === kind), touch.reach, ({ at }) => gap(at, touch.at))?.grab
    const handle = near('point') ?? near('side')
    if (handle) return handle
    // The plot does not go anywhere as a whole: everything that was measured on it would stay behind.
    return part.id !== PLOT && under(bench, touch).some(({ id }) => id === part.id) ? { kind: 'whole' } : null
  }

  return {
    view() {
      const scene = bench.scene()
      const change = changeNow()
      if (change) {
        return {
          isDrawing: false, hovered: null, entries: [], refusal: change.problem ?? undefined, hint: 'Relâchez pour garder ce changement.',
          overlay: [...ghostsOf(scene, change.part, change.problem !== null), ...change.marks],
        }
      }
      const selected = bench.selected()
      const over = hand && !stroke ? under(bench, hand)[0] : undefined
      return {
        isDrawing: false, hovered: over?.id ?? null, entries: selected ? figuresOf(scene.project, selected) : [], hint: hintFor(selected, scene.project.settings.ground !== undefined),
        overlay: [
          ...(over && over.id !== selected?.id ? contourOf(scene, over, 'hovered') : []),
          ...(selected ? handlesOf(selected).map(({ at, grab }): Overlay => ({ kind: 'handle', at, shape: grab.kind, id: `${grab.kind}-${grab.index}` })) : []),
        ],
      }
    },
    hover(touch) {
      hand = touch
    },
    down(touch) {
      hand = touch
      const selected = bench.selected()
      const grab = selected && grabAt(selected, touch)
      if (selected && grab) stroke = { press: touch, to: movementOf(bench.scene(), selected, grab, touch), isOnHandle: grab.kind !== 'whole', hasMoved: false }
      else bench.select(under(bench, touch)[0]?.id ?? null)
    },
    move(touch) {
      hand = touch
      if (stroke) stroke.hasMoved ||= gap(touch.at, stroke.press.at) > touch.reach * STILL
    },
    up(touch) {
      if (!stroke) return
      const done = stroke
      if (done.hasMoved) hand = touch
      const change = changeNow()
      stroke = null
      if (change?.problem) bench.refuse(change.problem)
      else if (change) bench.put(`Déplacer ${thePart(change.part)}`, change.part)
      else if (!done.isOnHandle) bench.select(nextUnder(bench, done.press))
    },
    abandon() {
      stroke = hand = null
    },
    type: (field, value) => giveFigure(bench, field, value),
    finish: () => bench.select(null),
    back() {
      const had = stroke !== null || bench.selected() !== null
      if (stroke) stroke = null
      else bench.select(null)
      return had
    },
    changed() {
      // What was being moved may be gone, or somewhere else.
      stroke = null
    },
  }
}

const under = (bench: LandBench, touch: Touch): LandPart[] => {
  const { project, storey } = bench.scene()
  return partsAt(landScene(project, storey), touch)
}

/** Touching again what is chosen takes what lies under it, then starts again from the top. */
export function nextUnder(bench: LandBench, touch: Touch): Id | null {
  const pile = under(bench, touch)
  const at = pile.findIndex(({ id }) => id === bench.selected()?.id)
  return at < 0 ? pile[0]?.id ?? null : pile[(at + 1) % pile.length]!.id
}

function hintFor(part: LandPart | null, hasLand: boolean): string {
  if (!hasLand) return 'Commencez par la limite du terrain.'
  if (!part) return 'Touchez une partie du terrain pour la choisir.'
  return part.kind === 'point' ? 'Tirez le point pour le déplacer, ou donnez sa hauteur.' : part.kind === 'plot' ? 'Tirez un angle ou un côté de la limite.' : 'Tirez pour déplacer, ou tirez un point.'
}
