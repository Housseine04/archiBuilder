import { TAP } from './constants'
import type { Spot2 } from './orbit'

/** What the hands mean, whatever they hold. Positions are in CSS pixels from the top left corner of the canvas. */
interface Hand {
  /** Something touches the picture: every movement stops. */
  press(): void
  beginTurn(): void
  /** `free` when the mouse is locked: it then points instead of pulling the picture. */
  turn(by: Spot2, free: boolean): void
  hold(at: Spot2): void
  carry(at: Spot2, scale: number): void
  letGo(turnSpeed: Spot2, slideSpeed: Spot2): void
  /** A palm came before the pen: what it moved is put back. */
  undo(): void
  wheel(at: Spot2, factor: number): void
  tap(at: Spot2): void
  twice(at: Spot2): void
  /** Whether the mouse may leave the screen while it turns the view. */
  locks(): boolean
}

interface Finger {
  at: Spot2
  from: Spot2
  since: number
  moved: boolean
}

const STILL: Spot2 = [0, 0]
/** A palm that landed this long before the pen has moved the view by mistake. */
const PALM_TIME = 600

/** Fingers and the mouse move the camera. The pen only points: it never does. */
export function listen(canvas: HTMLElement, hand: Hand): () => void {
  const fingers = new Map<number, Finger>()
  const ignored = new Set<number>()
  let pen: (Finger & { id: number }) | null = null
  let doing: 'nothing' | 'turn' | 'hold' = 'nothing'
  let spread = 1
  let trail: Array<{ at: Spot2; time: number }> = []
  let lastTap = { at: STILL, time: -Infinity }
  let began = 0
  let slides = false

  const spotOf = (event: MouseEvent): Spot2 => {
    const { left, top } = canvas.getBoundingClientRect()
    return [event.clientX - left, event.clientY - top]
  }
  const gap = (a: Spot2, b: Spot2) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const pair = () => {
    const [a, b] = [...fingers.values()]
    return { middle: [(a!.at[0] + b!.at[0]) / 2, (a!.at[1] + b!.at[1]) / 2] as Spot2, wide: Math.max(20, gap(a!.at, b!.at)) }
  }
  const follow = (at: Spot2, time: number) => {
    trail = [...trail.filter((entry) => time - entry.time < 90), { at, time }]
  }
  const speed = (time: number): Spot2 => {
    const first = trail[0]
    const last = trail.at(-1)
    // A finger that rested before it left keeps the picture still.
    if (!first || !last || last.time - first.time < 12 || time - last.time > 60) return STILL
    return [(last.at[0] - first.at[0]) / (last.time - first.time), (last.at[1] - first.at[1]) / (last.time - first.time)]
  }
  const isTap = (finger: Finger, time: number) => !finger.moved && time - finger.since < TAP.time

  function tapped(at: Spot2, time: number, withPen: boolean) {
    if (!withPen && time - lastTap.time < TAP.twice && gap(at, lastTap.at) < TAP.apart) {
      lastTap = { at, time: -Infinity }
      hand.twice(at)
      return
    }
    lastTap = { at, time }
    hand.tap(at)
  }

  function end(time: number, glides: boolean) {
    if (doing === 'turn') hand.letGo(glides ? speed(time) : STILL, STILL)
    if (doing === 'hold') hand.letGo(STILL, glides ? speed(time) : STILL)
    doing = 'nothing'
    if (document.pointerLockElement === canvas) document.exitPointerLock()
  }

  function down(event: PointerEvent) {
    event.preventDefault()
    canvas.focus({ preventScroll: true, focusVisible: false })
    const at = spotOf(event)
    const finger: Finger = { at, from: at, since: event.timeStamp, moved: false }
    if (event.pointerType === 'pen') {
      if (fingers.size > 0) {
        if (doing !== 'nothing' && event.timeStamp - began < PALM_TIME) hand.undo()
        end(event.timeStamp, false)
        for (const id of fingers.keys()) ignored.add(id)
        fingers.clear()
      }
      pen = { ...finger, id: event.pointerId }
      hand.press()
      return
    }
    if (pen || fingers.size >= 2) {
      ignored.add(event.pointerId)
      return
    }
    hand.press()
    if (event.pointerType !== 'mouse' || event.button === 0) canvas.setPointerCapture(event.pointerId)
    fingers.set(event.pointerId, finger)
    slides = event.pointerType === 'mouse' && (event.button !== 0 || event.shiftKey)
    if (fingers.size === 1) began = event.timeStamp
    if (fingers.size === 2) {
      end(event.timeStamp, false)
      for (const each of fingers.values()) each.moved = true
      const { middle, wide } = pair()
      hand.hold(middle)
      doing = 'hold'
      spread = wide
      trail = []
    }
  }

  function move(event: PointerEvent) {
    const at = spotOf(event)
    if (pen?.id === event.pointerId) {
      if (gap(at, pen.from) > TAP.move) pen.moved = true
      return
    }
    const finger = fingers.get(event.pointerId)
    if (!finger) return
    const locked = document.pointerLockElement === canvas
    const by: Spot2 = locked ? [event.movementX, event.movementY] : [at[0] - finger.at[0], at[1] - finger.at[1]]
    finger.at = at
    if (doing === 'nothing') {
      if (gap(at, finger.from) <= TAP.move) return
      finger.moved = true
      trail = []
      if (slides) {
        doing = 'hold'
        spread = 1
        hand.hold(finger.from)
      } else {
        doing = 'turn'
        hand.beginTurn()
        if (event.pointerType === 'mouse' && hand.locks()) lock(canvas)
      }
    }
    if (doing === 'turn') {
      hand.turn(by, locked)
      if (!locked) follow(at, event.timeStamp)
    } else if (fingers.size === 2) {
      const { middle, wide } = pair()
      hand.carry(middle, wide / spread)
      follow(middle, event.timeStamp)
    } else {
      hand.carry(at, 1)
      follow(at, event.timeStamp)
    }
  }

  function up(event: PointerEvent) {
    ignored.delete(event.pointerId)
    if (pen?.id === event.pointerId) {
      if (event.type === 'pointerup' && isTap(pen, event.timeStamp)) tapped(spotOf(event), event.timeStamp, true)
      pen = null
      return
    }
    const finger = fingers.get(event.pointerId)
    if (!finger) return
    fingers.delete(event.pointerId)
    const wasMoving = doing !== 'nothing'
    end(event.timeStamp, event.type === 'pointerup')
    // The finger that stays after a pinch does nothing more: it would only make the view jump.
    for (const id of fingers.keys()) ignored.add(id)
    fingers.clear()
    if (!wasMoving && event.type === 'pointerup' && event.button === 0 && isTap(finger, event.timeStamp)) tapped(spotOf(event), event.timeStamp, false)
  }

  function wheel(event: WheelEvent) {
    event.preventDefault()
    const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 24 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 400 : 1
    // A pinch on a trackpad arrives as small turns of the wheel with the control key.
    const by = Math.max(-240, Math.min(240, event.deltaY * lines)) * (event.ctrlKey ? 0.012 : 0.0022)
    hand.wheel(spotOf(event), Math.exp(-by))
  }

  const never = (event: Event) => event.preventDefault()
  const stop = new AbortController()
  const { signal } = stop
  Object.assign(canvas.style, { touchAction: 'none', userSelect: 'none', webkitUserSelect: 'none', webkitTouchCallout: 'none' })
  if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0
  canvas.addEventListener('pointerdown', down, { signal })
  canvas.addEventListener('pointermove', move, { signal })
  canvas.addEventListener('pointerup', up, { signal })
  canvas.addEventListener('pointercancel', up, { signal })
  canvas.addEventListener('wheel', wheel, { signal, passive: false })
  canvas.addEventListener('contextmenu', never, { signal })
  // Safari zooms the page with these.
  for (const name of ['gesturestart', 'gesturechange', 'touchstart', 'touchmove']) canvas.addEventListener(name, never, { signal, passive: false })
  return () => stop.abort()
}

function lock(canvas: HTMLElement) {
  if (!('requestPointerLock' in canvas)) return
  // Refused when the page is not in front: the drag then goes on without it.
  Promise.resolve(canvas.requestPointerLock()).catch(() => undefined)
}
