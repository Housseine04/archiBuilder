import { listen } from '../../view/gestures'

/** Display choices: the white space around a sheet in pixels, and the largest view in pixels per millimetre. */
const EDGE = 20
const CLOSEST = 24
/** The sharp picture is drawn once the hands rest this long. */
const REST = 110
const MOVE_TIME = 260
/** Time in which a sheet let go loses most of its speed. */
const GLIDE = 160

interface View {
  /** Place of the top left corner of the sheet, in pixels. */
  x: number
  y: number
  /** Pixels per millimetre. */
  scale: number
}

export interface Paper {
  /** Shows a sheet, whole when its size or its drawing is another one. */
  open(sheet: { id: string; url: string; width: number; height: number }): void
  zoom(factor: number): void
  fit(): void
  slide(dx: number, dy: number): void
  dispose(): void
}

/** A sheet under the fingers. The picture follows them at once, then a sharp one of what is visible replaces it. */
export function createPaper(frame: HTMLElement, image: HTMLImageElement, canvas: HTMLCanvasElement): Paper {
  let size = { width: 1, height: 1 }
  let id = ''
  let view: View = { x: 0, y: 0, scale: 1 }
  /** The whole sheet is in view, and stays so when the window changes. */
  let isWhole = true
  let base = 1
  let timer = 0
  let asked = 0
  let held: { view: View; at: readonly [number, number] } | null = null

  const room = () => ({ width: frame.clientWidth, height: frame.clientHeight })
  function whole(): View {
    const { width, height } = room()
    const scale = Math.max(0.01, Math.min((width - 2 * EDGE) / size.width, (height - 2 * EDGE) / size.height))
    return { scale, x: (width - size.width * scale) / 2, y: (height - size.height * scale) / 2 }
  }

  /** No smaller than whole, and never pushed out of sight. */
  function within({ x, y, scale }: View): View {
    const { width, height } = room()
    const next = Math.min(CLOSEST, Math.max(whole().scale, scale))
    const place = (at: number, long: number, space: number) => (long <= space - 2 * EDGE ? (space - long) / 2 : Math.min(EDGE, Math.max(space - EDGE - long, at)))
    return { scale: next, x: place(x, size.width * next, width), y: place(y, size.height * next, height) }
  }

  function show(next: View) {
    view = within(next)
    isWhole = view.scale <= whole().scale * 1.001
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

  function stop() {
    cancelAnimationFrame(asked)
    asked = 0
  }

  function goTo(goal: View) {
    stop()
    const [from, to, since] = [view, within(goal), performance.now()]
    const step = (now: number) => {
      const t = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : Math.min(1, Math.max(0, (now - since) / MOVE_TIME))
      const eased = 1 - (1 - t) ** 3
      const mix = (a: number, b: number) => a + (b - a) * eased
      show({ x: mix(from.x, to.x), y: mix(from.y, to.y), scale: mix(from.scale, to.scale) })
      asked = t < 1 ? requestAnimationFrame(step) : 0
    }
    asked = requestAnimationFrame(step)
  }

  /** What is under `at` stays there. */
  const around = ({ x, y, scale }: View, [ax, ay]: readonly [number, number], factor: number): View => {
    const next = Math.min(CLOSEST, Math.max(whole().scale, scale * factor))
    return { scale: next, x: ax - ((ax - x) * next) / scale, y: ay - ((ay - y) * next) / scale }
  }
  const middle = () => [room().width / 2, room().height / 2] as const

  function glide(speed: readonly [number, number]) {
    let [vx, vy] = speed
    let before = performance.now()
    const step = (now: number) => {
      const time = Math.min(50, now - before)
      before = now
      show({ ...view, x: view.x + vx * time, y: view.y + vy * time })
      const slower = Math.exp(-time / GLIDE)
      vx *= slower
      vy *= slower
      asked = Math.hypot(vx, vy) > 0.02 ? requestAnimationFrame(step) : 0
    }
    asked = requestAnimationFrame(step)
  }

  const unlisten = listen(frame, {
    press: stop,
    beginTurn: () => undefined,
    turn: ([dx, dy]) => show({ ...view, x: view.x + dx, y: view.y + dy }),
    hold: (at) => { held = { view, at } },
    carry(at, scale) {
      if (!held) return
      const next = around(held.view, held.at, scale)
      show({ ...next, x: next.x + at[0] - held.at[0], y: next.y + at[1] - held.at[1] })
    },
    letGo(turn, slide) {
      const speed = held ? slide : turn
      held = null
      if (Math.hypot(...speed) > 0.1) glide(speed)
    },
    undo: () => undefined,
    wheel(at, factor) {
      stop()
      show(around(view, at, factor))
    },
    tap: () => undefined,
    twice: (at) => goTo(isWhole ? around(view, at, 3) : whole()),
    locks: () => false,
  })
  const watcher = new ResizeObserver(() => (isWhole ? show(whole()) : show(view)))
  watcher.observe(frame)
  image.addEventListener('load', sharpen)

  return {
    open(sheet) {
      const isOther = sheet.id !== id || sheet.width !== size.width || sheet.height !== size.height
      id = sheet.id
      size = { width: sheet.width, height: sheet.height }
      if (isOther) {
        stop()
        base = whole().scale
        image.style.width = `${size.width * base}px`
        image.style.height = `${size.height * base}px`
        show(whole())
      }
      image.src = sheet.url
    },
    zoom: (factor) => goTo(around(view, middle(), factor)),
    fit: () => goTo(whole()),
    slide(dx, dy) {
      stop()
      show({ ...view, x: view.x + dx, y: view.y + dy })
    },
    dispose() {
      stop()
      unlisten()
      watcher.disconnect()
      image.removeEventListener('load', sharpen)
      clearTimeout(timer)
    },
  }
}
