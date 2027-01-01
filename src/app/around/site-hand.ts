import { changed } from '../../around/changes'
import { ownId } from '../../around/commands'
import { drawBuilding, lengthOf, outlineOf, plantTree, type Site } from '../../around/gestures'
import { isHidden } from '../../around/heights'
import type { Extract } from '../../around/types'
import type { Command, Id, Point, Surroundings } from '../../core/types'
import { ghost, measure } from '../../edit/ghost'
import type { Held } from '../../edit/snap'
import { createTrace, rectangle } from '../../edit/trace'
import type { Entry, Overlay, Touch } from '../../edit/types'
import { contains, type Polygon } from '../../plan/polygon'
import { TAP } from '../../view/constants'
import { REACH } from '../draft/constants'
import type { Hand, Tip } from '../draft/hands'
import { around as zoomed, carried, kept, toPlan, type Size, type Spot, type View } from '../draft/view'
import { HANDLE, MAGNET, SIDE_HANDLE, TREE } from './constants'
import { gripAt, middleAt, movedTo, standing, thingAt, turnedTo, wallsAround, type Grip, type Placement, type Placing } from './placing'
import { axesOf, endsOf, handleAt, handlesOf, heldOf, isSamePart, shapingOf, sideAt, type Grab, type Part, type Shaping } from './site-shaping'

/** What is added next: a building that the maps do not have, by its outline, or a tree. */
export type Tool = 'building' | 'tree'

export interface SiteShown {
  extract: Extract
  around: Surroundings
  footprint: readonly Polygon[]
  placement: Placement
  selected: Id | null
  /** The corner or the side of the selected neighbour that was touched last. */
  part: Part | null
  tool: Tool | null
  /** The height of the building that is being drawn, when it was given already. */
  height: number | null
  /** The north is not known: the building is only drawn there for now. */
  isOpen: boolean
}

/** The outline that is being drawn, for the figures beside the plan. */
export interface Drawing {
  corners: number
  entries: readonly Entry[]
}

/** What the hands ask. */
export interface SiteAsks {
  place(placing: Placing): void
  select(id: Id | null, part: Part | null): void
  /** While a gesture goes on, for the plan and the figures beside it. Null when it ends. */
  placing(placing: Placing | null): void
  look(view: View): void
  /** One gesture on a neighbour or a tree, as one step to undo. Gives the reason in French when it is refused. */
  run(label: string, commands: Command[]): string | null
  refuse(reason: string): void
  drawing(drawing: Drawing): void
  /** A building or a tree of the architect is there now. */
  added(id: Id): void
  /** Something over the plan changed. */
  paint(): void
}

export interface SitePlace {
  shown(): SiteShown
  view(): View
  size(): Size
  /** The Alt key: the building turns without stopping along the walls, and nothing holds the hand. */
  isFree(): boolean
}

/** What follows the hand, over the plan. */
export interface Over {
  overlay: readonly Overlay[]
  entries: readonly Entry[]
  /** A tree that is being moved. */
  tree: Point | null
  /** Where the Pencil or the mouse is, when it draws. */
  tip: Spot | null
}

export interface SiteHand extends Hand {
  over(): Over
  /** The outline that is being drawn: a typed length or angle, its last corner taken back, and its end. */
  type(field: string, value: number): string | null
  back(): boolean
  close(): void
  /** Another tool, or none: nothing half drawn stays. */
  reset(): void
}

type Stroke = { from: Spot; tip: Tip; hasMoved: boolean } & (
  | { kind: 'look' }
  | { kind: 'place'; grip: Grip; walls: Array<[Point, Point]> }
  | { kind: 'shape'; grab: Grab; id: Id; follow: ((hand: Touch) => Shaping) | null }
  | { kind: 'draw' }
  | { kind: 'plant' }
)

const FIELD = 'side'

/**
 * A stroke that starts on the building moves it, one on its ring turns it. One on the selected neighbour or tree moves it, one on a corner
 * or a side of its outline reshapes it. Any other slides the plan, and a touch that does not move points. Two fingers always look.
 */
export function createSiteHand({ shown, view, size, isFree }: SitePlace, asks: SiteAsks): SiteHand {
  let held: { view: View; at: Spot } | null = null
  let stroke: Stroke | null = null
  let placing: Placing | null = null
  let shaping: Shaping | null = null
  let tip: Spot | null = null
  /** What holds the hand around a place. Made again when the hand goes far, or when something changed. */
  let scene: { of: SiteShown; near: Point; held: Held } | null = null

  const siteOf = ({ extract, around }: SiteShown): Site => ({ extract, around })
  const reachOf = (by: Tip) => REACH[by] / view().scale
  /** Where the hand is, for the magnet: on a plan where a finger covers several metres, it holds no further than `MAGNET`. */
  const touchOf = (at: Spot, by: Tip): Touch => ({ at: toPlan(view(), at), reach: Math.min(reachOf(by), MAGNET), isFree: isFree() })

  function heldAround(near: Point, axes?: readonly [Point, Point]): Held {
    const now = shown()
    const isSame = scene !== null && (['extract', 'around', 'footprint', 'placement'] as const).every((what) => scene!.of[what] === now[what])
    if (!axes && scene && isSame && Math.hypot(near[0] - scene.near[0], near[1] - scene.near[1]) < 20) return scene.held
    const building = standing(now.footprint, now.placement)
    const made = heldOf(changed(now.extract, now.around), now.around, building, near, axes ?? axesOf(building))
    if (!axes) scene = { of: now, near, held: made }
    return made
  }

  /** The corners of the new building follow the directions of the one of the project. */
  const trace = createTrace({ scene: () => heldAround(tip ? toPlan(view(), tip) : (trace.points().at(-1) ?? middleAt(shown().footprint, shown().placement))) }, { least: 3, stroke: 'box', hasFaces: false })

  const look = (next: View) => {
    const { radius } = shown().extract
    asks.look(kept(next, { minX: -radius, minY: -radius, maxX: radius, maxY: radius }, size()))
  }
  const tell = (next: Placing | null) => {
    placing = next
    asks.placing(next)
  }
  const hold = (at: Spot) => { held = { view: view(), at } }
  const carry = (at: Spot, factor: number) => { if (held) look(carried(held.view, held.at, at, factor)) }
  const point = (at: Spot, by: Tip) => asks.select(thingAt(shown().extract, shown().around, toPlan(view(), at), reachOf(by)), null)
  const drawn = () => asks.drawing({ corners: trace.points().length, entries: trace.view().entries })

  /** What the hand takes of the selected neighbour or tree: a handle before the whole of it. */
  function grabAt(at: Point, reach: number): Grab | null {
    const { selected, around } = shown()
    if (selected === null || isHidden(around, selected)) return null
    const outline = outlineOf(siteOf(shown()), selected)
    if (!outline) {
      const tree = changed(shown().extract, around).trees.find((one) => one.id === selected)
      return tree && Math.hypot(tree.at[0] - at[0], tree.at[1] - at[1]) <= Math.max(reach, TREE) ? { kind: 'whole' } : null
    }
    return handleAt(handlesOf(outline, SIDE_HANDLE / view().scale), at, reach)?.part ?? (outline.some((part) => contains(part, at, reach / 2)) ? { kind: 'whole' } : null)
  }

  /** What the hand does to what it took. Lengths and alignments follow the longest side of a neighbour that is reshaped. */
  function following(id: Id, grab: Grab, from: Point, press: Touch) {
    const site = siteOf(shown())
    const outline = outlineOf(site, id)
    return shapingOf(site, heldAround(from, outline && axesOf(outline)), id, grab, press)
  }

  function add(corners: readonly Point[]) {
    const now = shown()
    const id = ownId(now.around)
    const made = drawBuilding(siteOf(now), id, corners, now.height)
    if ('refused' in made) return asks.refuse(made.refused)
    if (asks.run('Bâtiment ajouté', made.commands) !== null) return
    trace.clear()
    asks.added(id)
  }

  function plant(at: Point) {
    const now = shown()
    const id = ownId(now.around)
    const made = plantTree(siteOf(now), id, at, null)
    if ('refused' in made) return asks.refuse(made.refused)
    if (asks.run('Arbre ajouté', made.commands) === null) asks.added(id)
  }

  /** What a touch of the tool that draws has given. The first corner and the last one are touched again as widely as a handle is taken. */
  function given(touch: Touch, by: Tip) {
    const corners = trace.points()
    const isOn = (corner: Point | undefined) => corner !== undefined && Math.hypot(corner[0] - touch.at[0], corner[1] - touch.at[1]) <= reachOf(by)
    if (corners.length >= 3 && (isOn(corners[0]) || isOn(corners.at(-1)))) {
      trace.abandon()
      add(corners)
      return drawn()
    }
    const made = trace.up(touch)
    if (typeof made === 'object') add(rectangle(made.from, made.to, heldAround(made.from).axes))
    else if (made === 'closed' || made === 'finished') add(trace.points())
    drawn()
  }

  function end() {
    stroke = null
    shaping = null
    tell(null)
  }

  return {
    hover(at, by) {
      if (shown().tool !== 'building') return
      tip = at
      trace.hover(at && touchOf(at, by))
      asks.paint()
    },
    down(at, by) {
      const { footprint, placement, extract, around, tool, selected } = shown()
      const { scale } = view()
      const here = toPlan(view(), at)
      const start = { from: at, tip: by, hasMoved: false }
      hold(at)
      if (tool === 'building') {
        stroke = { ...start, kind: 'draw' }
        // A finger only puts a corner down when it leaves without having moved: it may be sliding the plan.
        if (by !== 'finger') {
          tip = at
          trace.down(touchOf(at, by))
        }
        return
      }
      if (tool === 'tree') {
        stroke = { ...start, kind: 'plant' }
        return
      }
      const grab = grabAt(here, reachOf(by))
      if (grab && selected !== null) {
        stroke = { ...start, kind: 'shape', grab, id: selected, follow: null }
        return
      }
      // A finger never moves the building of the project: it is the first thing under a hand that slides the plan.
      const grip = by !== 'finger' && footprint.length > 0 ? gripAt(here, footprint, placement, HANDLE.away / scale, Math.max(REACH[by], HANDLE.radius * 1.6) / scale) : null
      stroke = grip ? { ...start, kind: 'place', grip, walls: grip === 'turn' ? wallsAround(extract, around, middleAt(footprint, placement)) : [] } : { ...start, kind: 'look' }
    },
    move(at, by) {
      if (!stroke) return
      stroke.hasMoved ||= Math.hypot(at[0] - stroke.from[0], at[1] - stroke.from[1]) > (by === 'finger' ? TAP.move : TAP.move / 2)
      if (!stroke.hasMoved) return
      const { footprint, placement } = shown()
      const [from, now] = [toPlan(view(), stroke.from), toPlan(view(), at)]
      if (stroke.kind === 'place') return tell(stroke.grip === 'move' ? movedTo(placement, from, now) : turnedTo(footprint, placement, from, now, stroke.walls, isFree()))
      if (stroke.kind === 'shape') {
        stroke.follow ??= following(stroke.id, stroke.grab, from, touchOf(stroke.from, stroke.tip))
        // What is pulled stays in sight: a hand that goes on over the figures beside the plan leaves it at the edge.
        const { width, height } = size()
        shaping = stroke.follow?.(touchOf([Math.min(Math.max(at[0], 0), width), Math.min(Math.max(at[1], 0), height)], by)) ?? null
        return asks.paint()
      }
      if (stroke.kind === 'draw' && by !== 'finger') {
        tip = at
        trace.move(touchOf(at, by))
        return asks.paint()
      }
      carry(at, 1)
    },
    up(at, by) {
      const [done, last, made] = [stroke, placing, shaping]
      end()
      if (!done) return
      if (done.kind === 'place') {
        if (last) asks.place(last)
      } else if (done.kind === 'shape') {
        const { selected, part } = shown()
        if (made && 'refused' in made.done) asks.refuse(made.done.refused)
        else if (made && 'commands' in made.done && made.done.commands.length > 0) asks.run(made.label, made.done.commands)
        // A corner or a side that was touched or pulled is the one whose figures can be typed. Touched again, it is let go.
        const outline = done.grab.kind === 'whole' && !done.hasMoved && selected !== null ? outlineOf(siteOf(shown()), selected) : undefined
        const taken = done.grab.kind === 'whole' ? (outline && sideAt(outline, toPlan(view(), at), reachOf(by))) ?? null : made?.part ?? done.grab
        if (done.grab.kind !== 'whole' || !done.hasMoved) asks.select(selected, !done.hasMoved && isSamePart(part, taken) ? null : taken)
      } else if (done.kind === 'draw') {
        if (by !== 'finger') given(touchOf(at, by), by)
        else if (!done.hasMoved) {
          const touch = touchOf(at, by)
          trace.down(touch)
          given(touch, by)
        }
      } else if (done.kind === 'plant') {
        if (!done.hasMoved) plant(toPlan(view(), at))
      } else if (!done.hasMoved) point(at, by)
      asks.paint()
    },
    abandon() {
      trace.abandon()
      end()
      asks.paint()
    },
    tap: (at) => point(at, 'finger'),
    twice: (at) => look(zoomed(view(), at, 2)),
    press: () => undefined,
    hold, carry,
    letGo: () => { held = null },
    putBack: () => { if (held) look(held.view) },
    wheel: (at, factor) => look(zoomed(view(), at, factor)),
    // One finger takes what is selected, or puts down what is added. Nothing else: it slides the plan.
    fingerDraws: () => shown().selected !== null || shown().tool !== null,
    isSliding: () => false,

    over() {
      const now = shown()
      if (shaping) return { overlay: shaping.overlay, entries: [], tree: 'now' in shaping.done && typeof shaping.done.now[0] === 'number' ? shaping.done.now as Point : null, tip: null }
      if (now.tool === 'building') {
        const { overlay, entries } = trace.view()
        const box = trace.stroke()
        const ahead = box ? rectangle(box.from.at, box.to.at, heldAround(box.from.at).axes) : trace.ahead()
        return { overlay: [...(ahead.length > 2 ? [ghost([[...ahead]])] : []), ...overlay], entries, tree: null, tip }
      }
      const outline = now.selected !== null && !isHidden(now.around, now.selected) ? outlineOf(siteOf(now), now.selected) : undefined
      if (!outline) return { overlay: [], entries: [], tree: null, tip: null }
      const { part } = now
      const ends = part && endsOf(outline, part.at)
      const chosen: Overlay[] = !part || !ends ? [] : part.kind === 'corner' ? [{ kind: 'snap', at: ends[0], to: 'end' }]
        : [{ kind: 'line', points: ends, closed: false, look: 'selected' }, measure(...ends, FIELD)]
      return {
        overlay: [...chosen, ...handlesOf(outline, SIDE_HANDLE / view().scale).map(({ at, part: { kind, at: { part: a, ring, corner } } }): Overlay => ({ kind: 'handle', at, id: `${kind}-${a}-${ring}-${corner}`, shape: kind === 'corner' ? 'point' : 'side' }))],
        entries: part?.kind === 'side' && ends ? [{ field: FIELD, label: 'Longueur du côté', unit: 'm', value: lengthOf(outline, part.at) ?? null }] : [],
        tree: null, tip: null,
      }
    },
    type(field, value) {
      const reason = trace.type(field, value)
      drawn()
      asks.paint()
      return reason
    },
    back() {
      const isBack = trace.back()
      drawn()
      asks.paint()
      return isBack
    },
    close: () => add(trace.points()),
    reset() {
      trace.clear()
      tip = null
      end()
      drawn()
    },
  }
}
