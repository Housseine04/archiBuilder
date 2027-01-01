import { changed } from '../../around/changes'
import type { Id } from '../../core/types'
import { boxOf } from '../../plan/polygon'
import { listen } from '../draft/hands'
import { recentred, whole, type View } from '../draft/view'
import { SITE_LOOK } from './constants'
import { middleAt, type Placing } from './placing'
import { createSheet } from './sheet'
import { createSiteHand, type SiteAsks, type SiteShown } from './site-hand'
import { paintSite, sitePicture } from './site-paint'

/** The plan of the site on the screen, and the hands on it. */
export function createSiteBoard(frame: HTMLElement, canvas: HTMLCanvasElement, first: SiteShown, asks: Omit<SiteAsks, 'look' | 'paint'>) {
  let shown = first
  let picture = sitePicture(first.extract, first.around)
  let view: View = { x: 0, y: 0, scale: 2 }
  let placing: Placing | null = null
  let isFree = false

  const sheet = createSheet(frame, canvas, (pen, size) => paintSite(pen, { ...shown, picture, placing, over: hand.over() }, view, size), (before, after) => {
    view = before.width === 0 ? home() : recentred(view, before, after)
  })

  function home(): View {
    const [x, y] = middleAt(shown.footprint, shown.placement)
    return whole({ minX: x - SITE_LOOK, maxX: x + SITE_LOOK, minY: y - SITE_LOOK, maxY: y + SITE_LOOK }, sheet.size())
  }

  function look(next: View) {
    view = next
    sheet.ask()
  }

  const hand = createSiteHand({ shown: () => shown, view: () => view, size: sheet.size, isFree: () => isFree }, {
    ...asks, look,
    paint: () => sheet.ask(),
    placing(next) {
      placing = next
      asks.placing(next)
      sheet.ask()
    },
  })
  const hands = listen(frame, hand)
  const stop = new AbortController()
  for (const name of ['keydown', 'keyup'] as const) window.addEventListener(name, ({ altKey }) => { isFree = altKey }, { signal: stop.signal })

  return {
    show(next: SiteShown) {
      if (next.extract !== shown.extract || next.around !== shown.around) picture = sitePicture(next.extract, next.around)
      const isOther = next.tool !== shown.tool
      shown = next
      if (isOther) hand.reset()
      sheet.ask()
    },
    type: hand.type, back: hand.back, close: hand.close,
    zoom: (factor: number) => hand.wheel([sheet.size().width / 2, sheet.size().height / 2], factor),
    home: () => look(home()),
    /** Brings a neighbour or a tree into sight. */
    seek(id: Id) {
      const { neighbours, trees } = changed(shown.extract, shown.around)
      const found = [...neighbours.filter((one) => one.id === id).flatMap(({ footprint }) => footprint.flatMap(({ outer }) => outer)), ...trees.filter((one) => one.id === id).map(({ at }) => at)]
      if (found.length === 0) return
      const { minX, minY, maxX, maxY } = boxOf(found)
      const { width, height } = sheet.size()
      look({ ...view, x: width / 2 - ((minX + maxX) / 2) * view.scale, y: height / 2 + ((minY + maxY) / 2) * view.scale })
    },
    dispose() {
      stop.abort()
      hands.dispose()
      sheet.dispose()
    },
  }
}
