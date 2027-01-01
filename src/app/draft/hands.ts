import { TAP } from '../../view/constants'
import { PALM, STEADY } from './constants'
import type { Spot } from './view'

export type Tip = 'pen' | 'mouse' | 'finger'

/** What the hands mean on the plan. Positions are in pixels from its top left corner. */
export interface Hand {
  /** Above the plan without touching it, or null when it is gone. */
  hover(at: Spot | null, tip: Tip): void
  /** A stroke that draws. It ends with `up`, or with `abandon` when nothing of it may stay. */
  down(at: Spot, tip: Tip): void
  move(at: Spot, tip: Tip): void
  up(at: Spot, tip: Tip): void
  abandon(): void
  /** A finger that only points, once or twice at the same place. */
  tap(at: Spot): void
  twice(at: Spot): void
  /** Something touches the plan: every movement stops. */
  press(): void
  hold(at: Spot): void
  carry(at: Spot, factor: number): void
  /** With the speed of the hand, in pixels per millisecond. */
  letGo(speed: Spot): void
  /** A palm came before the Pencil: what it moved is put back. */
  putBack(): void
  wheel(at: Spot, factor: number): void
  /** Whether one finger draws, which the architect has to ask for. */
  fingerDraws(): boolean
  /** Whether the space bar is held: the mouse then slides the plan. */
  isSliding(): boolean
}

export interface Hands {
  /** Nothing half done stays. */
  drop(): void
  dispose(): void
}

interface Finger {
  at: Spot
  from: Spot
  since: number
  hasMoved: boolean
}

const STILL: Spot = [0, 0]
const gap = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** The Pencil and the mouse draw. Fingers move the plan, or point, unless they were asked to draw. */
export function listen(plan: HTMLElement, hand: Hand): Hands {
  const fingers = new Map<number, Finger>()
  let stroke: { id: number; tip: Tip } | null = null
  /** Where the finger that draws is. */
  let lastAt = STILL
  let doing: 'nothing' | 'slide' | 'pinch' = 'nothing'
  let start = { middle: STILL, wide: 1 }
  let trail: Array<{ at: Spot; time: number }> = []
  let lastTap = { at: STILL, time: -Infinity }
  let began = 0
  let penSeen = -Infinity

  const spotOf = (event: MouseEvent): Spot => {
    const { left, top } = plan.getBoundingClientRect()
    return [event.clientX - left, event.clientY - top]
  }
  const pair = () => {
    const [a, b] = [...fingers.values()].map(({ at }) => at) as [Spot, Spot]
    return { middle: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const, wide: Math.max(20, gap(a, b)) }
  }
  const follow = (at: Spot, time: number) => { trail = [...trail.filter((one) => time - one.time < 90), { at, time }] }
  const speed = (time: number): Spot => {
    const [first, last] = [trail[0], trail.at(-1)]
    // A hand that rested before it left keeps the plan still.
    if (!first || !last || last.time - first.time < 12 || time - last.time > 60) return STILL
    return [(last.at[0] - first.at[0]) / (last.time - first.time), (last.at[1] - first.at[1]) / (last.time - first.time)]
  }

  function rest(at: number | null) {
    if (doing !== 'nothing') hand.letGo(at === null ? STILL : speed(at))
    doing = 'nothing'
    // What is still on the glass does nothing more until it leaves.
    fingers.clear()
  }

  function draw(event: PointerEvent, tip: Tip) {
    stroke = { id: event.pointerId, tip }
    plan.setPointerCapture(event.pointerId)
    hand.press()
    hand.down(spotOf(event), tip)
  }

  function forget() {
    if (stroke) hand.abandon()
    stroke = null
  }

  function down(event: PointerEvent) {
    event.preventDefault()
    plan.focus({ preventScroll: true, focusVisible: false })
    const { pointerType, timeStamp: time } = event
    if (pointerType === 'pen') {
      penSeen = time
      if (doing !== 'nothing' && time - began < PALM.before) hand.putBack()
      rest(null)
      // The finger that was drawing was the side of the hand.
      forget()
      draw(event, 'pen')
      return
    }
    if (pointerType === 'mouse') {
      if (stroke || fingers.size > 0) return
      if (event.button === 0 && !hand.isSliding()) draw(event, 'mouse')
      else press(event)
      return
    }
    if (stroke?.tip === 'pen' || time - penSeen < PALM.after || Math.max(event.width, event.height) > PALM.width) return
    if (stroke) {
      // A second finger: this was not a stroke but the beginning of a pinch.
      const { id } = stroke
      forget()
      fingers.set(id, { at: lastAt, from: lastAt, since: time, hasMoved: true })
    } else if (hand.fingerDraws() && fingers.size === 0) {
      lastAt = spotOf(event)
      draw(event, 'finger')
      return
    }
    if (fingers.size < 2) press(event)
  }

  function press(event: PointerEvent) {
    const at = spotOf(event)
    hand.press()
    plan.setPointerCapture(event.pointerId)
    if (fingers.size === 0) began = event.timeStamp
    fingers.set(event.pointerId, { at, from: at, since: event.timeStamp, hasMoved: false })
    if (fingers.size < 2) return
    if (doing !== 'nothing') hand.letGo(STILL)
    for (const finger of fingers.values()) finger.hasMoved = true
    start = pair()
    hand.hold(start.middle)
    doing = 'pinch'
    trail = []
  }

  function move(event: PointerEvent) {
    const at = spotOf(event)
    const tip = event.pointerType === 'pen' ? 'pen' : event.pointerType === 'mouse' ? 'mouse' : 'finger'
    if (tip === 'pen') penSeen = event.timeStamp
    if (stroke?.id === event.pointerId) {
      lastAt = at
      hand.move(at, tip)
      return
    }
    const finger = fingers.get(event.pointerId)
    if (!finger) {
      if (tip !== 'finger' && event.buttons === 0 && !stroke) hand.hover(at, tip)
      return
    }
    finger.at = at
    if (doing === 'nothing') {
      if (gap(at, finger.from) <= (tip === 'mouse' ? STEADY : TAP.move)) return
      finger.hasMoved = true
      trail = []
      doing = 'slide'
      hand.hold(at)
    }
    if (doing === 'pinch') {
      const { middle, wide } = pair()
      if (trail.length === 0 && gap(middle, start.middle) < STEADY && Math.abs(wide - start.wide) < STEADY) return
      hand.carry(middle, wide / start.wide)
      follow(middle, event.timeStamp)
    } else {
      hand.carry(at, 1)
      follow(at, event.timeStamp)
    }
  }

  function up(event: PointerEvent) {
    const isLost = event.type !== 'pointerup'
    if (event.pointerType === 'pen') penSeen = event.timeStamp
    if (stroke?.id === event.pointerId) {
      const { tip } = stroke
      stroke = null
      if (isLost) hand.abandon()
      else hand.up(spotOf(event), tip)
      return
    }
    const finger = fingers.get(event.pointerId)
    if (!finger) return
    const isTap = !isLost && doing === 'nothing' && !finger.hasMoved && event.button === 0 && event.timeStamp - finger.since < TAP.time
    rest(isLost ? null : event.timeStamp)
    if (isTap && event.pointerType !== 'mouse') tapped(spotOf(event), event.timeStamp)
  }

  function tapped(at: Spot, time: number) {
    const isSecond = time - lastTap.time < TAP.twice && gap(at, lastTap.at) < TAP.apart
    lastTap = { at, time: isSecond ? -Infinity : time }
    if (isSecond) hand.twice(at)
    else hand.tap(at)
  }

  function leave(event: PointerEvent) {
    if (!stroke && event.pointerType !== 'touch') hand.hover(null, event.pointerType === 'pen' ? 'pen' : 'mouse')
  }

  function wheel(event: WheelEvent) {
    event.preventDefault()
    if (stroke) return
    const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 24 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 400 : 1
    // A pinch on a trackpad arrives as small turns of the wheel with the control key.
    const by = Math.max(-240, Math.min(240, event.deltaY * lines)) * (event.ctrlKey ? 0.012 : 0.0022)
    hand.wheel(spotOf(event), Math.exp(-by))
  }

  function drop() {
    forget()
    rest(null)
  }

  const never = (event: Event) => event.preventDefault()
  const stop = new AbortController()
  const { signal } = stop
  plan.addEventListener('pointerdown', down, { signal })
  plan.addEventListener('pointermove', move, { signal })
  // The last one also comes after the others, when there is nothing left to end.
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) plan.addEventListener(name, up, { signal })
  plan.addEventListener('pointerleave', leave, { signal })
  plan.addEventListener('wheel', wheel, { signal, passive: false })
  plan.addEventListener('contextmenu', never, { signal })
  // Safari zooms the page, selects or shows its magnifying glass with these.
  for (const name of ['gesturestart', 'gesturechange', 'touchstart', 'touchmove']) plan.addEventListener(name, never, { signal, passive: false })
  window.addEventListener('blur', drop, { signal })
  document.addEventListener('visibilitychange', drop, { signal })
  return {
    drop,
    dispose() {
      drop()
      stop.abort()
    },
  }
}
