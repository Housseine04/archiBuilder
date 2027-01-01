import type { Extract } from '../../around/types'
import type { Id, Point, Surroundings } from '../../core/types'
import type { Polygon } from '../../plan/polygon'
import { TAP } from '../../view/constants'
import { REACH } from '../draft/constants'
import type { Hand, Tip } from '../draft/hands'
import { around as zoomed, carried, kept, toPlan, type Size, type Spot, type View } from '../draft/view'
import { HANDLE } from './constants'
import { gripAt, middleAt, movedTo, thingAt, turnedTo, wallsAround, type Grip, type Placement, type Placing } from './placing'

export interface SiteShown {
  extract: Extract
  around: Surroundings
  footprint: readonly Polygon[]
  placement: Placement
  selected: Id | null
  /** The north is not known: the building is only drawn there for now. */
  isOpen: boolean
}

/** What the hands ask. */
export interface SiteAsks {
  place(placing: Placing): void
  select(id: Id | null): void
  /** While a gesture goes on, for the plan and the figures beside it. Null when it ends. */
  placing(placing: Placing | null): void
  look(view: View): void
}

export interface SitePlace {
  shown(): SiteShown
  view(): View
  size(): Size
  /** The Alt key: the building turns without stopping along the walls. */
  isFree(): boolean
}

/** A stroke that starts on the building moves it, one on its handle turns it, any other slides the plan. Fingers only look and point. */
export function createSiteHand({ shown, view, size, isFree }: SitePlace, asks: SiteAsks): Hand {
  let held: { view: View; at: Spot } | null = null
  let stroke: { from: Spot; grip: Grip | null; hasMoved: boolean; walls: Array<[Point, Point]> } | null = null
  let placing: Placing | null = null

  const look = (next: View) => {
    const { radius } = shown().extract
    asks.look(kept(next, { minX: -radius, minY: -radius, maxX: radius, maxY: radius }, size()))
  }
  const tell = (next: Placing | null) => {
    placing = next
    asks.placing(next)
  }
  const reachOf = (tip: Tip) => REACH[tip] / view().scale
  const hold = (at: Spot) => { held = { view: view(), at } }
  const carry = (at: Spot, factor: number) => { if (held) look(carried(held.view, held.at, at, factor)) }
  const point = (at: Spot, tip: Tip) => asks.select(thingAt(shown().extract, toPlan(view(), at), reachOf(tip)))

  return {
    hover: () => undefined,
    down(at, tip) {
      const { footprint, placement, extract, around } = shown()
      const { scale } = view()
      const grip = footprint.length > 0 ? gripAt(toPlan(view(), at), footprint, placement, HANDLE.away / scale, Math.max(REACH[tip], HANDLE.radius * 1.6) / scale) : null
      stroke = { from: at, grip, hasMoved: false, walls: grip === 'turn' ? wallsAround(extract, around, middleAt(footprint, placement)) : [] }
      hold(at)
    },
    move(at) {
      if (!stroke) return
      stroke.hasMoved ||= Math.hypot(at[0] - stroke.from[0], at[1] - stroke.from[1]) > TAP.move / 2
      if (!stroke.hasMoved) return
      if (!stroke.grip) return carry(at, 1)
      const { footprint, placement } = shown()
      const [from, now] = [toPlan(view(), stroke.from), toPlan(view(), at)]
      tell(stroke.grip === 'move' ? movedTo(placement, from, now) : turnedTo(footprint, placement, from, now, stroke.walls, isFree()))
    },
    up(at, tip) {
      const [done, last] = [stroke, placing]
      stroke = null
      tell(null)
      if (last) asks.place(last)
      else if (done && !done.hasMoved && !done.grip) point(at, tip)
    },
    abandon() {
      stroke = null
      tell(null)
    },
    tap: (at) => point(at, 'finger'),
    twice: (at) => look(zoomed(view(), at, 2)),
    press: () => undefined,
    hold, carry,
    letGo: () => { held = null },
    putBack: () => { if (held) look(held.view) },
    wheel: (at, factor) => look(zoomed(view(), at, factor)),
    fingerDraws: () => false,
    isSliding: () => false,
  }
}
