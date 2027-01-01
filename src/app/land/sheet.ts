import type { Point } from '../../core/types'
import type { Mark } from '../../draw/types'
import type { LandBoard } from '../../edit/land'
import type { Overlay, Touch } from '../../edit/types'
import type { Box } from '../../plan/polygon'
import { createSheet } from '../around/sheet'
import { COLOUR, EMPTY, REACH } from '../draft/constants'
import { listen, type Tip } from '../draft/hands'
import { paintOverlay, type Figure } from '../draft/overlay'
import { batchesOf, paintBatches, paintGrid } from '../draft/paint'
import { around, carried, kept, recentred, toPlan, whole, type Spot, type View } from '../draft/view'
import { createStore, type Store } from '../store'
import { FINER, PIXELS } from './constants'
import { paintSigns, signPicture, type SignPicture } from './paint'

/** What the plan of the land shows under the hand. */
export interface LandPicture {
  /** The building, in millimetres at 1:50. */
  building: readonly Mark[]
  /** The signs of the land for a scale: millimetres of paper for one metre. */
  signs(mm: number): Mark[]
  /** Where the small section is cut. */
  cut: readonly [Point, Point] | null
  /** Around all of it, in metres. */
  box: Box | null
}

export interface LandSheetState {
  scale: number
  /** A stroke is being made, and whether it began low on the plan. */
  isBusy: boolean
  isLow: boolean
}

export interface Aids {
  isFree: boolean
  isStraight: boolean
  isSliding: boolean
  hasMagnet: boolean
  fingerDraws: boolean
}

export interface LandSheet {
  state: Store<LandSheetState>
  show(picture: LandPicture): void
  aid(change: Partial<Aids>): void
  zoom(factor: number): void
  fit(): void
  slide(dx: number, dy: number): void
  dispose(): void
}

/** Lower than this on the plan, the figures of what is drawn would cover it, in pixels. */
const LOW = 130
/** The building is only the ground on which the land is drawn. */
const PALE = 0.5
const NOWHERE: Box = { minX: -EMPTY / 2, minY: -EMPTY / 2, maxX: EMPTY / 2, maxY: EMPTY / 2 }

/** The plan of the land on the screen, and the hands on it. The Pencil and the mouse draw, fingers move the plan. */
export function createLandSheet(frame: HTMLElement, plan: HTMLCanvasElement, over: HTMLCanvasElement, board: LandBoard, onFigure: (field: string) => void): LandSheet {
  const state = createStore<LandSheetState>({ scale: 1, isBusy: false, isLow: false })
  const aids: Aids = { isFree: false, isStraight: false, isSliding: false, hasMagnet: true, fingerDraws: false }
  let view: View = { x: 0, y: 0, scale: 1 }
  let picture: LandPicture = { building: [], signs: () => [], cut: null, box: null }
  let building: ReturnType<typeof batchesOf> = []
  let signs: SignPicture | null = null
  let figures: Figure[] = []
  let tip: Spot | null = null
  let held: { view: View; at: Spot } | null = null
  /** The whole land is in sight, and stays so when the window changes. */
  let isWhole = true
  let isOnFigure = false
  /** The last place of the hand, given to the board once for each picture of the screen. */
  let waiting: { what: 'hover' | 'move'; at: Spot | null; tip: Tip } | null = null

  const under = createSheet(frame, plan, (pen, size) => {
    pen.fillStyle = COLOUR.sheet
    pen.fillRect(0, 0, size.width, size.height)
    paintGrid(pen, view, size)
    pen.globalAlpha = PALE
    paintBatches(pen, building, view, plan.width / size.width)
    pen.globalAlpha = 1
    const mm = FINER ** Math.round(Math.log(view.scale / PIXELS) / Math.log(FINER))
    if (signs?.mm !== mm) signs = signPicture(picture.signs(mm), mm)
    paintSigns(pen, signs, view)
  }, (before, after) => look(isWhole || before.width === 0 ? whole(extent(), after) : recentred(view, before, after), isWhole))

  const above = createSheet(frame, over, (pen, size) => {
    tell()
    pen.clearRect(0, 0, size.width, size.height)
    const { overlay, entries } = board.state()
    const cut: Overlay[] = picture.cut ? [{ kind: 'line', points: [...picture.cut], closed: false, look: 'guide' }] : []
    figures = paintOverlay(pen, { overlay: [...cut, ...overlay], entries }, view, tip, [])
  })

  const extent = () => picture.box ?? NOWHERE
  const touchOf = (at: Spot, by: Tip): Touch => ({ at: toPlan(view, at), reach: REACH[by] / view.scale, isFree: aids.isFree || !aids.hasMagnet, isStraight: aids.isStraight })

  function look(next: View, isAll = false) {
    view = next
    isWhole = isAll
    state.set({ scale: view.scale })
    under.ask()
    above.ask()
  }
  const show = (next: View) => look(kept(next, extent(), under.size()))

  function tell() {
    if (!waiting) return
    const { what, at, tip: by } = waiting
    waiting = null
    if (what === 'hover') board.hover(at && touchOf(at, by))
    else if (at) board.move(touchOf(at, by))
  }

  function wait(what: 'hover' | 'move', at: Spot | null, by: Tip) {
    waiting = { what, at, tip: by }
    if (at) tip = at
    above.ask()
  }

  const figureAt = ([x, y]: Spot) => figures.find(({ left, right, top, bottom }) => x >= left && x <= right && y >= top && y <= bottom)

  const hands = listen(frame, {
    hover: (at, by) => wait('hover', at, by),
    down(at, by) {
      waiting = null
      const figure = figureAt(at)
      isOnFigure = figure !== undefined
      if (figure) return onFigure(figure.field)
      tip = at
      state.set({ isBusy: true, isLow: at[1] > under.size().height - LOW })
      board.down(touchOf(at, by))
    },
    move(at, by) {
      if (!isOnFigure) wait('move', at, by)
    },
    up(at, by) {
      // A quick stroke can end before the next picture.
      tell()
      if (isOnFigure) return
      state.set({ isBusy: false })
      board.up(touchOf(at, by))
    },
    abandon() {
      waiting = null
      if (isOnFigure) return
      state.set({ isBusy: false })
      board.abandon()
    },
    tap(at) {
      const figure = figureAt(at)
      if (figure) onFigure(figure.field)
      else board.tap(touchOf(at, 'finger'))
    },
    twice: () => fit(),
    press() {},
    hold: (at) => { held = { view, at } },
    carry(at, factor) {
      if (held) show(carried(held.view, held.at, at, factor))
    },
    letGo: () => { held = null },
    putBack() {
      if (held) show(held.view)
    },
    wheel: (at, factor) => show(around(view, at, factor)),
    fingerDraws: () => aids.fingerDraws,
    isSliding: () => aids.isSliding,
  })

  const fit = () => look(whole(extent(), under.size()), true)
  const unfollow = board.subscribe(above.ask)

  return {
    state,
    show(next) {
      const isFirst = picture.box === null && next.box !== null
      if (next.building !== picture.building) building = batchesOf(next.building)
      picture = next
      signs = null
      // What is drawn on an empty sheet does not move it under the hand.
      if (isFirst && isWhole && !state.get().isBusy && under.size().width > 0) fit()
      under.ask()
      above.ask()
    },
    aid: (change) => void Object.assign(aids, change),
    zoom(factor) {
      const { width, height } = under.size()
      show(around(view, [width / 2, height / 2], factor))
    },
    fit,
    slide: (dx, dy) => show({ ...view, x: view.x + dx, y: view.y + dy }),
    dispose() {
      hands.dispose()
      unfollow()
      under.dispose()
      above.dispose()
    },
  }
}
