import type { Point } from '../../core/types'
import type { Mark } from '../../draw/types'
import type { Board, Touch } from '../../edit/types'
import type { Box } from '../../plan/polygon'
import type { Signs } from '../land/on-plan'
import { paintSigns, signsAt, type SignPicture } from '../land/paint'
import { createMotion, type View } from '../parts/motion'
import { createStore, type Store } from '../store'
import { COLOUR, EMPTY, REACH } from './constants'
import { listen, type Tip } from './hands'
import { paintOverlay, type Figure } from './overlay'
import { batchesOf, paintBatches, paintGrid, paintLabels, type Name } from './paint'
import type { Label, Picture } from './picture'
import { createRest } from './rest'
import { around, carried, kept, recentred, revealed, toPlan, whole, type Size, type Spot } from './view'

/** Keys that change what the hand does, while they are held, and what the switches say. */
export interface Aids {
  isFree: boolean
  isStraight: boolean
  isSliding: boolean
  hasMagnet: boolean
  fingerDraws: boolean
}

export interface EaselState {
  view: View
  size: Size
  /** Around all that is drawn, in metres, or null while there is nothing. */
  box: Box | null
  /** Where the Pencil or the mouse was last, so that nothing opens under the hand. */
  tip: Spot | null
  /** Where the hand was last put down to draw. */
  pressed: Spot | null
  /** A stroke is being made. */
  isBusy: boolean
  /** The figures on the plan that open their field. */
  figures: readonly Figure[]
}

/** The plan on the screen: what is seen of it, and the hands on it. */
export interface Easel {
  state: Store<EaselState>
<<<<<<< ours
  /** `land` is drawn under the storey. Null where there is none. */
  show(picture: Picture, below: readonly Mark[], land: Signs | null): void
=======
  show(picture: Picture, below: readonly Mark[]): void
  /** What lies under the plan changed. */
  repaint(): void
>>>>>>> theirs
  aid(change: Partial<Aids>): void
  zoom(factor: number): void
  fit(): void
  /** Brings a part of the plan into sight. */
  reveal(box: Box): void
  slide(dx: number, dy: number): void
  /** Gives back what was in sight, for the next time. Null for the whole plan. */
  dispose(): Place | null
}

/** A part of a plan on a screen of some size. */
export type Place = Pick<EaselState, 'view' | 'size'>

interface Sheets {
  frame: HTMLElement
  plan: HTMLCanvasElement
  /** Above the plan, and drawn again alone while the hand moves. */
  over: HTMLCanvasElement
}

/** The largest number of pixels drawn for one of the screen: more cannot be seen. */
const FINEST = 3
const HERE: Point = [0, 0]
const NOWHERE: Box = { minX: -EMPTY / 2, minY: -EMPTY / 2, maxX: EMPTY / 2, maxY: EMPTY / 2 }

export function createEasel({ frame, plan, over }: Sheets, board: Board, before: Place | null, onFigure: (field: string) => void, paintUnder?: (pen: CanvasRenderingContext2D, view: View, ratio: number) => void): Easel {
  const state = createStore<EaselState>({ view: before?.view ?? { x: 0, y: 0, scale: 1 }, size: { width: 0, height: 0 }, box: null, tip: null, pressed: null, isBusy: false, figures: [] })
  const aids: Aids = { isFree: false, isStraight: false, isSliding: false, hasMagnet: true, fingerDraws: false }
  const [planPen, overPen] = [plan.getContext('2d')!, over.getContext('2d')!]
  let drawing: { batches: ReturnType<typeof batchesOf>; below: ReturnType<typeof batchesOf>; labels: readonly Label[]; land: Signs | null } | null = null
  let signs: SignPicture | null = null
  let box: Box | null = null
  let names: Name[] = []
  /** From the hand to the point of the room whose name it took, in metres. */
  let aside: Point = HERE
  /** The whole plan is in view, and stays so when the window changes. */
  let isWhole = before === null
  /** To be brought into sight once the screen has a size. */
  let sought: Box | null = null
  let isPlanOld = true
  let isOverOld = true
  let asked = 0
  /** The last place of the hand, given to the board once for each picture. */
  let waiting: { what: 'hover' | 'move'; at: Spot | null; tip: Tip } | null = null
  let last: { what: 'hover' | 'move'; at: Spot; tip: Tip } | null = null
  let held: { view: View; at: Spot } | null = null
  /** The stroke began on a figure: it opens it, and draws nothing. */
  let isOnFigure = false

  const motion = createMotion()
  const rest = createRest()

  const extent = () => box ?? NOWHERE
  const touchOf = (at: Spot, tip: Tip): Touch => {
    const { view } = state.get()
    const [x, y] = toPlan(view, at)
    return { at: [x + aside[0], y + aside[1]], reach: REACH[tip] / view.scale, isFree: aids.isFree || !aids.hasMagnet, isStraight: aids.isStraight }
  }

  /** A room is taken by the whole of its name, and not only by its point. What can be pulled there comes first. */
  function takeName([left, top]: Spot, tip: Tip) {
    aside = HERE
    const { tool, overlay } = board.state()
    const name = tool === 'select' && names.find(({ minX, maxX, minY, maxY }) => left >= minX && left <= maxX && top >= minY && top <= maxY)
    if (!name) return
    const { at: [x, y], reach } = touchOf([left, top], tip)
    if (overlay.some((one) => one.kind === 'handle' && Math.hypot(one.at[0] - x, one.at[1] - y) <= reach)) return
    aside = [name.at[0] - x, name.at[1] - y]
  }

  function ask() {
    asked ||= requestAnimationFrame(draw)
  }

  function draw() {
    asked = 0
    tell()
    const { view, size, tip } = state.get()
    const ratio = plan.width / size.width
    if (isPlanOld && size.width > 0) {
      isPlanOld = false
      planPen.setTransform(ratio, 0, 0, ratio, 0, 0)
      planPen.fillStyle = COLOUR.sheet
      planPen.fillRect(0, 0, size.width, size.height)
      paintGrid(planPen, view, size)
      paintUnder?.(planPen, view, ratio)
      if (drawing) {
        paintBatches(planPen, drawing.below, view, ratio, { fill: COLOUR.below })
        if (drawing.land) paintSigns(planPen, signs = signsAt(view.scale, drawing.land, signs), view)
        paintBatches(planPen, drawing.batches, view, ratio)
        names = paintLabels(planPen, drawing.labels, view)
      }
    }
    if (isOverOld && size.width > 0) {
      isOverOld = false
      overPen.setTransform(ratio, 0, 0, ratio, 0, 0)
      overPen.clearRect(0, 0, size.width, size.height)
      const figures = paintOverlay(overPen, board.state(), view, tip, names)
      const { figures: before } = state.get()
      if (figures.length !== before.length || figures.some(({ left, top }, i) => left !== before[i]!.left || top !== before[i]!.top)) state.set({ figures })
    }
  }

  /** Gives the board what is waiting. */
  function tell() {
    if (!waiting) return
    const { what, at, tip } = waiting
    waiting = null
    if (what === 'move' && at) board.move(touchOf(at, tip))
    else {
      if (at) takeName(at, tip)
      board.hover(at && touchOf(at, tip))
    }
  }

  function show(next: View) {
    const { size } = state.get()
    const view = kept(next, extent(), size)
    isWhole = false
    state.set({ view })
    isPlanOld = isOverOld = true
    ask()
  }

  const goTo = (goal: View, isAll = false) => motion.goTo(state.get().view, goal, (view) => {
    show(view)
    isWhole = isAll
  })

  function slide(dx: number, dy: number) {
    const { view } = state.get()
    show({ ...view, x: view.x + dx, y: view.y + dy })
  }

  function wait(what: 'hover' | 'move', at: Spot | null, tip: Tip) {
    waiting = { what, at, tip }
    last = at && { what, at, tip }
    // A finger hides its place: what it does is written beside it all the same.
    if (at) state.set({ tip: at })
    isOverOld = true
    ask()
  }

  const figureAt = ([x, y]: Spot) => state.get().figures.find(({ left, right, top, bottom }) => x >= left && x <= right && y >= top && y <= bottom)

  const hands = listen(frame, {
    hover(at, tip) {
      if (at) rest.follow(at, performance.now())
      else {
        // What was shown where the hand stood still is what its figures are for.
        const stood = rest.leave(performance.now())
        if (stood) wait('hover', stood, tip)
        tell()
      }
      wait('hover', at, tip)
    },
    down(at, tip) {
      waiting = null
      rest.leave(0)
      const figure = figureAt(at)
      isOnFigure = figure !== undefined
      if (figure) return onFigure(figure.field)
      last = { what: 'move', at, tip }
      state.set({ tip: at, pressed: at, isBusy: true })
      takeName(at, tip)
      board.down(touchOf(at, tip))
    },
    move(at, tip) {
      if (!isOnFigure) wait('move', at, tip)
    },
    up(at, tip) {
      // A quick stroke can end before the next picture.
      tell()
      last = null
      if (isOnFigure) return
      state.set({ tip: at, isBusy: false })
      board.up(touchOf(at, tip))
    },
    abandon() {
      waiting = null
      last = null
      if (isOnFigure) return
      state.set({ isBusy: false })
      board.abandon()
    },
    tap(at) {
      const figure = figureAt(at)
      if (figure) return onFigure(figure.field)
      takeName(at, 'finger')
      board.tap(touchOf(at, 'finger'))
    },
    twice: () => fit(),
    press: motion.stop,
    hold: (at) => { held = { view: state.get().view, at } },
    carry(at, factor) {
      if (held) show(carried(held.view, held.at, at, factor))
    },
    letGo(speed) {
      held = null
      motion.coast(speed, slide)
    },
    putBack() {
      if (held) show(held.view)
    },
    wheel(at, factor) {
      motion.stop()
      show(around(state.get().view, at, factor))
    },
    fingerDraws: () => aids.fingerDraws,
    isSliding: () => aids.isSliding,
  })

  const fit = () => goTo(whole(extent(), state.get().size), true)

  function reveal(box: Box) {
    const { view, size } = state.get()
    sought = size.width === 0 ? box : null
    if (sought) return
    const next = revealed(view, box, size)
    if (next !== view) goTo(next)
  }

  const watcher = new ResizeObserver(() => {
    const [now, after] = [state.get().size, { width: frame.clientWidth, height: frame.clientHeight }]
    if (after.width === 0 || after.height === 0 || (after.width === now.width && after.height === now.height)) return
    hands.drop()
    motion.stop()
    const ratio = Math.min(devicePixelRatio || 1, FINEST)
    for (const canvas of [plan, over]) {
      canvas.width = Math.round(after.width * ratio)
      canvas.height = Math.round(after.height * ratio)
    }
    state.set({ size: after, view: isWhole ? whole(extent(), after) : recentred(state.get().view, now.width === 0 ? before!.size : now, after) })
    isPlanOld = isOverOld = true
    // At once: a canvas that changes its size is empty.
    draw()
    if (sought) reveal(sought)
  })
  watcher.observe(frame)

  const unfollow = board.subscribe(() => {
    isOverOld = true
    ask()
  })

  return {
    state,
    show(picture, below, land) {
      const isFirst = drawing === null
      if (land !== drawing?.land) signs = null
      drawing = { batches: batchesOf(picture.marks), below: batchesOf(below), labels: picture.labels, land }
      const wasEmpty = box === null
      box = picture.box
      state.set({ box })
      isPlanOld = isOverOld = true
      const { size } = state.get()
      if (isFirst && isWhole && size.width > 0) state.set({ view: whole(extent(), size) })
      // What is drawn on an empty sheet does not move it under the hand.
      if (!isFirst && wasEmpty && box) isWhole = false
      ask()
    },
    repaint() {
      isPlanOld = true
      ask()
    },
    aid(change) {
      Object.assign(aids, change)
      // The same place, with other rules.
      if (last && ('isFree' in change || 'isStraight' in change)) wait(last.what, last.at, last.tip)
    },
    zoom: (factor) => goTo(around(state.get().view, [state.get().size.width / 2, state.get().size.height / 2], factor)),
    fit, reveal,
    slide(dx, dy) {
      motion.stop()
      slide(dx, dy)
    },
    dispose() {
      const { view, size } = state.get()
      hands.dispose()
      motion.stop()
      cancelAnimationFrame(asked)
      watcher.disconnect()
      unfollow()
      return isWhole || size.width === 0 ? null : { view, size }
    },
  }
}
