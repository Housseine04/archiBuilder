import { vi } from 'vitest'
import { createEasel, type Easel, type Place } from '../src/app/draft/easel'
import { listenKeys } from '../src/app/draft/keys'
import type { Asked } from '../src/app/draft/pad'
import type { Spot } from '../src/app/draft/view'
import type { Board } from '../src/edit/types'

/** A screen without a browser: hands and keys that are made up, and pictures that are drawn when the test asks for them. */

const SIZE = { width: 1000, height: 800 }
/** The plan at the start: its origin is 100 px from the left and 700 px from the top, and one metre takes 100 px. */
const START = { x: 100, y: 700, scale: 100 }

class Box extends EventTarget {
  clientWidth = SIZE.width
  clientHeight = SIZE.height
  width = 0
  height = 0
  getBoundingClientRect() { return { left: 0, top: 0, right: SIZE.width, bottom: SIZE.height, ...SIZE } }
  setPointerCapture() {}
  focus() {}
  /** The element around it, when it stands beside the plan. */
  within: string | null
  constructor(within: string | null = null) {
    super()
    this.within = within
  }
  contains(other: unknown) { return !(other instanceof Box) || other.within === null }
  closest(selector: string) { return selector === this.within ? this : null }
  /** Nothing is looked at here: every pen stroke is accepted. */
  getContext() {
    return new Proxy({}, { get: (_, name) => (name === 'measureText' ? () => ({ width: 40 }) : () => {}), set: () => true })
  }
}

type Kind = 'pen' | 'touch' | 'mouse'

/** Without a place of before, the plan is at its start. */
export function createScreen(board: Board, before: Place | null = null) {
  let clock = 1000
  let pictures = new Map<number, (now: number) => void>()
  let last = 0
  let resized = () => {}
  const page = new EventTarget()
  vi.stubGlobal('window', page)
  vi.stubGlobal('document', Object.assign(new EventTarget(), { body: new Box() }))
  vi.stubGlobal('Element', Box)
  vi.stubGlobal('WheelEvent', { DOM_DELTA_LINE: 1, DOM_DELTA_PAGE: 2 })
  vi.stubGlobal('devicePixelRatio', 2)
  vi.stubGlobal('performance', { now: () => clock })
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('requestAnimationFrame', (draw: (now: number) => void) => {
    pictures.set(++last, draw)
    return last
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => pictures.delete(id))
  vi.stubGlobal('ResizeObserver', class {
    constructor(heard: () => void) { resized = heard }
    observe() { resized() }
    disconnect() {}
  })

  const frame = new Box()
  const figures: string[] = []
  const asked: Asked[] = []
  const easel: Easel = createEasel(
    { frame, plan: new Box(), over: new Box() } as unknown as Parameters<typeof createEasel>[0], board, before, (field) => figures.push(field),
  )
  if (!before) easel.state.set({ view: START })
  listenKeys({ root: frame as unknown as HTMLElement, board, easel, ask: (one) => asked.push(one) })

  function send(target: EventTarget, type: string, fields: object, on?: EventTarget) {
    const event = Object.assign(new Event(type, { cancelable: true }), fields)
    if (on) Object.defineProperty(event, 'target', { value: on })
    Object.defineProperty(event, 'timeStamp', { value: clock })
    target.dispatchEvent(event)
  }
  /** Draws until nothing moves any more. */
  function draw() {
    for (let i = 0; i < 400 && pictures.size > 0; i++) {
      clock += 16
      const now = pictures
      pictures = new Map()
      for (const picture of now.values()) picture(clock)
    }
  }
  const wait = (time: number) => { clock += time }

  function pointer(pointerType: Kind, pointerId: number, button = 0) {
    let at: Spot = [0, 0]
    const tell = (type: string, buttons: number, fields: object = {}) =>
      send(frame, type, { pointerType, pointerId, button, buttons, clientX: at[0], clientY: at[1], width: 20, height: 20, ...fields })
    const one = {
      down(next: Spot, fields?: object) {
        at = next
        tell('pointerdown', 1, fields)
        return one
      },
      /** In a few steps, as a hand does. */
      move(next: Spot) {
        const from = at
        for (let i = 1; i <= 4; i++) {
          wait(16)
          at = [from[0] + ((next[0] - from[0]) * i) / 4, from[1] + ((next[1] - from[1]) * i) / 4]
          tell('pointermove', 1)
        }
        return one
      },
      up() {
        wait(16)
        tell('pointerup', 0)
        return one
      },
      cancel: () => tell('pointercancel', 0),
      lose: () => tell('lostpointercapture', 0),
      hover(next: Spot) {
        at = next
        tell('pointermove', 0)
        draw()
      },
      leave: () => {
        tell('pointerleave', 0)
        draw()
      },
      tap(next: Spot) {
        one.down(next)
        wait(60)
        one.up()
      },
    }
    return one
  }

  return {
    easel, figures, asked, draw, wait,
    view: () => easel.state.get().view,
    /** Pixels of a place of the plan, as it is seen now. */
    spot: ([x, y]: readonly [number, number]): Spot => {
      const view = easel.state.get().view
      return [view.x + x * view.scale, view.y - y * view.scale]
    },
    pen: () => pointer('pen', 50),
    finger: (id = 1) => pointer('touch', id),
    mouse: (button = 0) => pointer('mouse', 90, button),
    wheel: ([clientX, clientY]: Spot, deltaY: number) => send(frame, 'wheel', { clientX, clientY, deltaY, deltaMode: 0, ctrlKey: false }),
    /** `within` is where the keyboard is, when it is not on the plan. */
    press(key: string, fields: object = {}, within?: string) {
      send(page, 'keydown', { key, code: '', ...fields }, within === undefined ? undefined : new Box(within))
      draw()
    },
    release: (key: string) => send(page, 'keyup', { key }),
    blur: () => send(page, 'blur', {}),
    /** The tablet is turned. */
    turn(width: number, height: number) {
      Object.assign(frame, { clientWidth: width, clientHeight: height })
      resized()
    },
  }
}
