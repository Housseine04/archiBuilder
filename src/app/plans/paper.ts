import { listen } from '../../view/gestures'
import { createMotion, scaledAt, type View } from '../parts/motion'
import { EDGE, wholeIn, type Size } from './whole'

/** Display choice: the largest view, in pixels per millimetre. */
const CLOSEST = 24
/** The sharp picture is drawn once the hands rest this long. */
const REST = 110

export interface Paper {
  /** Shows a sheet, whole when its size or its drawing is another one. */
  open(sheet: { id: string; url: string; width: number; height: number }): void
  zoom(factor: number): void
  fit(): void
  slide(dx: number, dy: number): void
  dispose(): void
}

/** A sheet under the fingers. The picture follows them at once, then a sharp one of what is visible replaces it. `buttons` stand in a corner of the frame. */
export function createPaper(frame: HTMLElement, image: HTMLImageElement, canvas: HTMLCanvasElement, buttons: HTMLElement): Paper {
  let size: Size = { width: 1, height: 1 }
  let id = ''
  /** From the top left corner of the sheet, and in pixels for one millimetre. */
  let view: View = { x: 0, y: 0, scale: 1 }
  const motion = createMotion()
  /** The whole sheet is in view, and stays so when the window changes. */
  let isWhole = true
  let base = 1
  let timer = 0
  let held: { view: View; at: readonly [number, number] } | null = null

  const room = () => ({ width: frame.clientWidth, height: frame.clientHeight })
  const whole = () => wholeIn(size, room(), buttons.offsetWidth > 0 ? { left: buttons.offsetLeft, top: buttons.offsetTop } : null)

  /** No smaller than whole, and never pushed out of sight. */
  function within({ x, y, scale }: View): View {
    const { width, height } = room()
    const { view, ...part } = whole()
    const next = Math.min(CLOSEST, Math.max(view.scale, scale))
    const place = (at: number, long: number, space: number, part: number) => {
      if (long <= part - 2 * EDGE + 0.01) return (part - long) / 2
      const ends = [EDGE, space - EDGE - long]
      return Math.min(Math.max(...ends), Math.max(Math.min(...ends), at))
    }
    return { scale: next, x: place(x, size.width * next, width, part.width), y: place(y, size.height * next, height, part.height) }
  }

  function show(next: View) {
    view = within(next)
    isWhole = view.scale <= whole().view.scale * 1.001
    image.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale / base})`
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
    const place = [view.x * ratio, view.y * ratio, size.width * view.scale * ratio, size.height * view.scale * ratio] as const
    pen.fillStyle = '#fff'
    pen.fillRect(...place)
    pen.drawImage(image, ...place)
    canvas.style.visibility = 'visible'
  }

  const goTo = (goal: View) => motion.goTo(view, within(goal), show)
  const slide = (dx: number, dy: number) => show({ ...view, x: view.x + dx, y: view.y + dy })

  /** What is under `at` stays there. */
  const around = (view: View, at: readonly [number, number], factor: number): View =>
    scaledAt(view, at, Math.min(CLOSEST, Math.max(whole().view.scale, view.scale * factor)))
  const middle = () => [room().width / 2, room().height / 2] as const

  const unlisten = listen(frame, {
    press: motion.stop,
    beginTurn: () => undefined,
    turn: ([dx, dy]) => slide(dx, dy),
    hold: (at) => { held = { view, at } },
    carry(at, scale) {
      if (!held) return
      const next = around(held.view, held.at, scale)
      show({ ...next, x: next.x + at[0] - held.at[0], y: next.y + at[1] - held.at[1] })
    },
    letGo(turned, slid) {
      motion.coast(held ? slid : turned, slide)
      held = null
    },
    undo: () => undefined,
    wheel(at, factor) {
      motion.stop()
      show(around(view, at, factor))
    },
    tap: () => undefined,
    twice: (at) => goTo(isWhole ? around(view, at, 3) : whole().view),
    locks: () => false,
  })
  const watcher = new ResizeObserver(() => (isWhole ? show(whole().view) : show(view)))
  watcher.observe(frame)
  image.addEventListener('load', sharpen)

  return {
    open(sheet) {
      const isOther = sheet.id !== id || sheet.width !== size.width || sheet.height !== size.height
      id = sheet.id
      size = { width: sheet.width, height: sheet.height }
      if (isOther) {
        motion.stop()
        base = whole().view.scale
        image.style.width = `${size.width * base}px`
        image.style.height = `${size.height * base}px`
        show(whole().view)
      }
      image.src = sheet.url
    },
    zoom: (factor) => goTo(around(view, middle(), factor)),
    fit: () => goTo(whole().view),
    slide(dx, dy) {
      motion.stop()
      slide(dx, dy)
    },
    dispose() {
      motion.stop()
      unlisten()
      watcher.disconnect()
      image.removeEventListener('load', sharpen)
      clearTimeout(timer)
    },
  }
}
