import type { Spot } from '../../draw/types'
import { toCroquis, type Place } from '../../croquis/spots'
import { REACH, STEADY } from '../draft/constants'
import { listen, type Tip } from '../draft/hands'
import type { Bench } from './bench'
import { carried, kept, whole, type Size, type View } from './view'

/** The sharp picture is drawn once the hands rest this long, in milliseconds. */
const REST = 110
const MOVE_TIME = 260
/** Time in which a sheet let go loses most of its speed. */
const GLIDE = 160
/** A mouse says nothing of its pressure. */
const USUAL_PRESSURE = 0.5

export interface Layers {
  frame: HTMLElement
  image: HTMLImageElement
  canvas: HTMLCanvasElement
  /** The notes, in millimetres of the sheet. */
  over: SVGGElement
}

export interface Table {
  /** Shows a croquis, whole when it is another one. */
  open(sheet: { id: string; url: string } & Size & Place): void
  zoom(factor: number): void
  fit(): void
  slide(dx: number, dy: number): void
  dispose(): void
}

/** A croquis under the hands: fingers slide the sheet, and the Pencil or the mouse take what the bench says. */
export function createTable({ frame, image, canvas, over }: Layers, bench: Bench): Table {
  let sheet: { id: string } & Size & Place = { id: '', width: 1, height: 1, at: [0, 0], scale: 1 }
  let view: View = { x: 0, y: 0, scale: 1 }
  /** The whole sheet is in view, and stays so when the window changes. */
  let isWhole = true
  let base = 1
  let [timer, asked] = [0, 0]
  let held: { view: View; at: Spot } = { view, at: [0, 0] }
  let stroke: { from: Spot; hasMoved: boolean; slides: boolean } | null = null
  let latest: PointerEvent | null = null

  const room = (): Size => ({ width: frame.clientWidth, height: frame.clientHeight })
  const spotOf = ([x, y]: Spot): Spot => toCroquis(sheet, [(x - view.x) / view.scale, (y - view.y) / view.scale])
  const reachOf = (tip: Tip) => REACH[tip] / (view.scale * sheet.scale)
  const pressure = (event = latest) => (event?.pointerType === 'pen' ? event.pressure : USUAL_PRESSURE)
  const gap = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1])

  function show(next: View) {
    view = kept(next, sheet, room())
    isWhole = view.scale <= whole(sheet, room()).scale * 1.001
    image.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale / base})`
    over.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.scale})`)
    canvas.style.visibility = 'hidden'
    clearTimeout(timer)
    timer = window.setTimeout(sharpen, REST)
  }

  function sharpen() {
    if (!image.complete || image.naturalWidth === 0) return
    const ratio = Math.min(devicePixelRatio || 1, 2)
    const { width, height } = room()
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    const pen = canvas.getContext('2d')
    if (!pen) return
    const place = [view.x * ratio, view.y * ratio, sheet.width * view.scale * ratio, sheet.height * view.scale * ratio] as const
    pen.fillStyle = '#fff'
    pen.fillRect(...place)
    pen.drawImage(image, ...place)
    canvas.style.visibility = 'visible'
  }

  function stop() {
    cancelAnimationFrame(asked)
    asked = 0
  }

  function goTo(goal: View) {
    stop()
    const [from, to, since] = [view, kept(goal, sheet, room()), performance.now()]
    const step = (now: number) => {
      const t = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : Math.min(1, Math.max(0, (now - since) / MOVE_TIME))
      const mix = (a: number, b: number) => a + (b - a) * (1 - (1 - t) ** 3)
      show({ x: mix(from.x, to.x), y: mix(from.y, to.y), scale: mix(from.scale, to.scale) })
      asked = t < 1 ? requestAnimationFrame(step) : 0
    }
    asked = requestAnimationFrame(step)
  }

  function glide([vx, vy]: Spot) {
    let before = performance.now()
    const step = (now: number) => {
      const time = Math.min(50, now - before)
      before = now
      show({ ...view, x: view.x + vx * time, y: view.y + vy * time })
      vx *= Math.exp(-time / GLIDE)
      vy *= Math.exp(-time / GLIDE)
      asked = Math.hypot(vx, vy) > 0.02 ? requestAnimationFrame(step) : 0
    }
    asked = requestAnimationFrame(step)
  }

  const larger = (at: Spot, factor: number) => carried(view, at, at, factor, sheet, room())
  const middle = (): Spot => [room().width / 2, room().height / 2]
  const carry = (at: Spot, factor: number) => show(carried(held.view, held.at, at, factor, sheet, room()))

  const ends = new AbortController()
  // The hands say where, this says how strongly, and where the Pencil went since the last picture.
  for (const name of ['pointerdown', 'pointermove', 'pointerup'] as const) frame.addEventListener(name, (event) => { latest = event }, { capture: true, signal: ends.signal })
  const atOf = (event: PointerEvent): Spot => {
    const { left, top } = frame.getBoundingClientRect()
    return [event.clientX - left, event.clientY - top]
  }

  const hands = listen(frame, {
    press: stop,
    hover: (at) => bench.hover(at && spotOf(at)),
    down(at, tip) {
      const spot = spotOf(at)
      const slides = tip === 'mouse' && !bench.takes(spot, reachOf(tip), tip)
      stroke = { from: at, hasMoved: false, slides }
      held = { view, at }
      if (!slides) bench.down(spot, reachOf(tip), pressure())
    },
    move(at) {
      if (!stroke) return
      if (!stroke.hasMoved && bench.state.get().doing.step !== 'write' && gap(at, stroke.from) <= STEADY) return
      stroke.hasMoved = true
      if (stroke.slides) return carry(at, 1)
      const all = latest?.getCoalescedEvents?.() ?? []
      bench.move(all.length > 0 ? all.map((event) => [...spotOf(atOf(event)), pressure(event)] as const) : [[...spotOf(at), pressure()]])
    },
    up(at, tip) {
      if (stroke?.slides) {
        if (!stroke.hasMoved) bench.tap(spotOf(at), reachOf(tip))
      } else bench.up()
      stroke = null
    },
    abandon() {
      if (stroke?.slides) show(held.view)
      else bench.abandon()
      stroke = null
    },
    tap: (at) => bench.tap(spotOf(at), reachOf('finger')),
    twice: (at) => goTo(isWhole ? larger(at, 3) : whole(sheet, room())),
    hold: (at) => { held = { view, at } },
    carry,
    letGo: (speed) => { if (Math.hypot(...speed) > 0.1) glide(speed) },
    putBack: () => show(held.view),
    wheel(at, factor) {
      stop()
      show(larger(at, factor))
    },
    fingerDraws: () => latest !== null && bench.takes(spotOf(atOf(latest)), reachOf('finger'), 'finger'),
    isSliding: () => false,
  })
  const watcher = new ResizeObserver(() => show(isWhole ? whole(sheet, room()) : view))
  watcher.observe(frame)
  image.addEventListener('load', sharpen, { signal: ends.signal })

  return {
    open({ url, ...next }) {
      const isOther = next.id !== sheet.id || next.width !== sheet.width || next.height !== sheet.height
      sheet = next
      if (isOther) {
        stop()
        base = whole(sheet, room()).scale
        image.style.width = `${sheet.width * base}px`
        image.style.height = `${sheet.height * base}px`
        show(whole(sheet, room()))
      }
      if (image.src !== url) image.src = url
    },
    zoom: (factor) => goTo(larger(middle(), factor)),
    fit: () => goTo(whole(sheet, room())),
    slide(dx, dy) {
      stop()
      show({ ...view, x: view.x + dx, y: view.y + dy })
    },
    dispose() {
      stop()
      hands.dispose()
      ends.abort()
      watcher.disconnect()
      clearTimeout(timer)
    },
  }
}
