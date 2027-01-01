import type { Box } from '../../plan/polygon'
import { COLOUR, GLIDE, SLIDE, ZOOM_STEP } from '../draft/constants'
import { listen, type Tip } from '../draft/hands'
import { around, carried, kept, recentred, type Size, type Spot, type View } from '../draft/view'
import { createStore, type Store } from '../store'

export type Pen = CanvasRenderingContext2D

/** What lies on the table, and what the hands do to it. Places are on the screen, in pixels. */
export interface Guest {
  box(): Box
  paint(pen: Pen, view: View, size: Size, ratio: number): void
  /** Where the magnifying glass looks, or null. The tip hides this place. */
  glass(view: View): Spot | null
  /** One finger draws as the Pencil does. Two fingers always move the sheet. */
  fingerDraws(): boolean
  down(at: Spot, tip: Tip, view: View): void
  move(at: Spot, view: View): void
  up(at: Spot, view: View): void
  abandon(): void
  tap(at: Spot, view: View): void
  /** The hands rest: what is seen can be made sharper. */
  rest?(view: View, size: Size, ratio: number): void
}

export interface Lightbox {
  state: Store<{ view: View; size: Size }>
  repaint(): void
  /** A new picture: everything is shown. */
  fit(): void
  zoom(factor: number): void
  /** Brings a place of the view to the middle. */
  centre(x: number, y: number): void
  slide(dx: number, dy: number): void
  dispose(): void
}

/** Display choices, in pixels and milliseconds: the magnifying glass, how far it stays from the tip, and when the hands are at rest. */
const GLASS = { radius: 68, away: 118, closer: 3 }
const REST = 160
const FINEST = 3
/** White space around the whole sheet, in pixels. */
const EDGE = 20

/** The whole of it, in the middle. */
function whole({ minX, minY, maxX, maxY }: Box, { width, height }: Size): View {
  const scale = Math.min((width - 2 * EDGE) / (maxX - minX), (height - 2 * EDGE) / (maxY - minY))
  return { scale, x: width / 2 - ((minX + maxX) / 2) * scale, y: height / 2 + ((minY + maxY) / 2) * scale }
}

export function createLightbox(frame: HTMLElement, canvas: HTMLCanvasElement, guest: Guest): Lightbox {
  const state = createStore({ view: { x: 0, y: 0, scale: 1 } as View, size: { width: 0, height: 0 } as Size })
  const pen = canvas.getContext('2d')!
  let isWhole = true
  let [asked, moving, timer] = [0, 0, 0]
  let held: { view: View; at: Spot } | null = null
  const viewNow = () => state.get().view

  function draw() {
    asked = 0
    const { view, size } = state.get()
    if (size.width === 0) return
    const ratio = canvas.width / size.width
    pen.setTransform(ratio, 0, 0, ratio, 0, 0)
    guest.paint(pen, view, size, ratio)
    const looked = guest.glass(view)
    if (looked) magnify(looked, view, size, ratio)
  }

  function magnify([x, y]: Spot, view: View, size: Size, ratio: number) {
    const { radius, away, closer } = GLASS
    const side = Math.max(radius + 4, Math.min(size.width - radius - 4, x))
    // Above the hand, or beside it when there is no room above.
    const at: Spot = y - away - radius > 4 ? [side, y - away] : [x + away < size.width - radius ? x + away : x - away, Math.max(radius + 4, y)]
    const near = around(view, [x, y], closer)
    pen.save()
    pen.beginPath()
    pen.arc(...at, radius, 0, 2 * Math.PI)
    pen.clip()
    guest.paint(pen, { ...near, x: near.x + at[0] - x, y: near.y + at[1] - y }, size, ratio)
    pen.restore()
    pen.setTransform(ratio, 0, 0, ratio, 0, 0)
    pen.strokeStyle = COLOUR.ink
    pen.lineWidth = 1
    pen.beginPath()
    pen.arc(...at, radius, 0, 2 * Math.PI)
    // A cross that leaves the place itself free.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      pen.moveTo(at[0] + dx * 7, at[1] + dy * 7)
      pen.lineTo(at[0] + dx * 22, at[1] + dy * 22)
    }
    pen.stroke()
  }

  const ask = () => { asked ||= requestAnimationFrame(draw) }
  function settle() {
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      const { view, size } = state.get()
      if (size.width > 0) guest.rest?.(view, size, canvas.width / size.width)
    }, REST)
  }
  function show(next: View, isAll = false) {
    isWhole = isAll
    state.set({ view: isAll ? next : kept(next, guest.box(), state.get().size) })
    ask()
    settle()
  }
  function stop() {
    cancelAnimationFrame(moving)
    moving = 0
  }
  function glide([speedX, speedY]: Spot) {
    let before = performance.now()
    let left = 1
    const step = (now: number) => {
      const time = Math.min(50, now - before)
      before = now
      const view = viewNow()
      show({ ...view, x: view.x + speedX * left * time, y: view.y + speedY * left * time })
      left *= Math.exp(-time / GLIDE)
      moving = Math.hypot(speedX, speedY) * left > 0.02 ? requestAnimationFrame(step) : 0
    }
    moving = requestAnimationFrame(step)
  }
  const fit = () => {
    stop()
    if (state.get().size.width > 0) show(whole(guest.box(), state.get().size), true)
  }

  const hands = listen(frame, {
    hover: () => undefined,
    down(at, tip) { guest.down(at, tip, viewNow()); ask() },
    move(at) { guest.move(at, viewNow()); ask() },
    up(at) { guest.up(at, viewNow()); ask() },
    abandon() { guest.abandon(); ask() },
    tap(at) { guest.tap(at, viewNow()); ask() },
    twice() {
      guest.abandon()
      fit()
    },
    press: stop,
    hold: (at) => { held = { view: viewNow(), at } },
    carry(at, factor) { if (held) show(carried(held.view, held.at, at, factor)) },
    letGo(speed) {
      held = null
      if (Math.hypot(...speed) > 0.1) glide(speed)
    },
    putBack() { if (held) show(held.view) },
    wheel(at, factor) {
      stop()
      show(around(viewNow(), at, factor))
    },
    fingerDraws: guest.fingerDraws,
    isSliding: () => false,
  })

  const watcher = new ResizeObserver(() => {
    const [before, after] = [state.get().size, { width: frame.clientWidth, height: frame.clientHeight }]
    if (after.width === 0 || after.height === 0 || (after.width === before.width && after.height === before.height)) return
    stop()
    const ratio = Math.min(devicePixelRatio || 1, FINEST)
    canvas.width = Math.round(after.width * ratio)
    canvas.height = Math.round(after.height * ratio)
    const view = viewNow()
    state.set({ size: after })
    show(isWhole ? whole(guest.box(), after) : recentred(view, before, after), isWhole)
    // At once: a canvas that changes its size is empty.
    draw()
  })
  watcher.observe(frame)

  const zoom = (factor: number) => {
    const { view, size } = state.get()
    show(around(view, [size.width / 2, size.height / 2], factor))
  }
  const slide = (dx: number, dy: number) => show({ ...viewNow(), x: viewNow().x + dx, y: viewNow().y + dy })
  const key = (event: KeyboardEvent) => {
    const does: Record<string, () => void> = {
      '+': () => zoom(ZOOM_STEP), '=': () => zoom(ZOOM_STEP), '-': () => zoom(1 / ZOOM_STEP), 0: fit,
      ArrowLeft: () => slide(SLIDE, 0), ArrowRight: () => slide(-SLIDE, 0), ArrowUp: () => slide(0, SLIDE), ArrowDown: () => slide(0, -SLIDE),
    }
    const act = does[event.key]
    if (!act || event.metaKey || event.ctrlKey || event.target !== frame) return
    event.preventDefault()
    act()
  }
  frame.addEventListener('keydown', key)

  return {
    state,
    repaint: ask,
    fit,
    zoom,
    centre(x, y) {
      const { view, size } = state.get()
      show({ ...view, x: size.width / 2 - x * view.scale, y: size.height / 2 + y * view.scale })
    },
    slide,
    dispose() {
      hands.dispose()
      stop()
      cancelAnimationFrame(asked)
      clearTimeout(timer)
      watcher.disconnect()
      frame.removeEventListener('keydown', key)
      // Safari keeps the memory of a canvas that is only forgotten.
      canvas.width = canvas.height = 0
    },
  }
}
