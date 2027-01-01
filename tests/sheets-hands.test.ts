import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Point } from '../src/core/types'
import { createCropping, goesAround } from '../src/app/sheets/cropping'
import { boxOf } from '../src/app/sheets/flat'
import { createLightbox, type Guest, type Lightbox } from '../src/app/sheets/lightbox'
import { createLining } from '../src/app/sheets/lining'
import { pressed } from '../src/app/sheets/keypad'
import { createReading } from '../src/app/sheets/reading'
import type { Note } from '../src/sheets/notes'
import { toProject } from '../src/sheets/place'
import type { Corners, Spot } from '../src/sheets/types'

/** A sheet of 2000 × 1000 pixels on a screen of 1040 × 540: with 20 pixels around it, one pixel of the screen is two of the sheet. */
const SIZE = { width: 2000, height: 1000 }
const SCREEN = { width: 1040, height: 540 }
const at = ([x, y]: Spot): Spot => [x / 2 + 20, y / 2 + 20]

type Kind = 'pen' | 'touch' | 'mouse'

class Box extends EventTarget {
  clientWidth = SCREEN.width
  clientHeight = SCREEN.height
  width = 0
  height = 0
  getBoundingClientRect() { return { left: 0, top: 0 } }
  setPointerCapture() {}
  focus() {}
  /** Nothing is looked at here: every stroke of the pen is accepted. */
  getContext() { return new Proxy({}, { get: () => () => {}, set: () => true }) }
}

let clock = 1000
beforeEach(() => {
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout: () => 0 }))
  vi.stubGlobal('document', new EventTarget())
  vi.stubGlobal('WheelEvent', { DOM_DELTA_LINE: 1, DOM_DELTA_PAGE: 2 })
  vi.stubGlobal('devicePixelRatio', 2)
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.stubGlobal('ResizeObserver', class {
    heard: () => void
    constructor(heard: () => void) { this.heard = heard }
    observe() { this.heard() }
    disconnect() {}
  })
})
afterEach(() => vi.unstubAllGlobals())

function tableFor(hands: Omit<Guest, 'box' | 'paint'>, box = () => boxOf(SIZE)) {
  const frame = new Box()
  const table = createLightbox(frame as unknown as HTMLElement, new Box() as unknown as HTMLCanvasElement, { ...hands, box, paint: () => {} })
  const send = (type: string, kind: Kind, [clientX, clientY]: Spot, pointerId = 1) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { pointerType: kind, pointerId, clientX, clientY, button: 0, buttons: 1, width: 20, height: 20 })
    Object.defineProperty(event, 'timeStamp', { value: clock += 16 })
    frame.dispatchEvent(event)
  }
  return {
    table,
    send,
    /** Down, along, and up. */
    stroke(from: Spot, to: Spot, kind: Kind = 'pen') {
      send('pointerdown', kind, from)
      send('pointermove', kind, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2])
      send('pointermove', kind, to)
      send('pointerup', kind, to)
      clock += 1000
    },
    tap(place: Spot, kind: Kind) {
      send('pointerdown', kind, place)
      send('pointerup', kind, place)
      clock += 1000
    },
  }
}

const near = (found: readonly number[] | undefined, expected: readonly number[], digits = 6) => {
  expect(found).toHaveLength(expected.length)
  expected.forEach((value, i) => expect(found![i]).toBeCloseTo(value, digits))
}
const viewOf = (table: Lightbox) => table.state.get().view

describe('reading a sheet', () => {
  const note = { id: 'n', at: [[1000, 500]] } as unknown as Note

  test('a stroke of the Pencil shows the two ends of a dimension', () => {
    const reading = createReading(SIZE, () => [])
    tableFor(reading.hands).stroke([120, 220], [320, 220])
    // 200 pixels of the screen are 400 pixels of the sheet, from (200, 400).
    near(reading.state.get().pointed!.flat(), [200, 400, 600, 400])
  })

  test('a tap shows where a figure is written, with the Pencil as with a finger', () => {
    for (const kind of ['pen', 'touch', 'mouse'] as const) {
      const reading = createReading(SIZE, () => [note])
      tableFor(reading.hands).tap([120, 220], kind)
      near(reading.state.get().pointed!.flat(), [200, 400])
    }
  })

  test('a tap on a figure that is already noted opens it', () => {
    const reading = createReading(SIZE, () => [note])
    tableFor(reading.hands).tap(at([1000, 500]), 'touch')
    expect(reading.state.get()).toMatchObject({ selected: 'n', pointed: null })
  })

  test('an end can be taken again, and the other one stays', () => {
    const reading = createReading(SIZE, () => [])
    const { stroke } = tableFor(reading.hands)
    stroke([120, 220], [320, 220])
    stroke([322, 218], [420, 220])
    near(reading.state.get().pointed!.flat(), [200, 400, 800, 400])
  })

  test('a finger moves the sheet, and draws only when it was asked to', () => {
    const reading = createReading(SIZE, () => [])
    const { stroke, table } = tableFor(reading.hands)
    const before = viewOf(table)
    stroke([120, 220], [220, 260], 'touch')
    expect(reading.state.get().pointed).toBeNull()
    // The movement counts from where the finger had clearly left its place, half of the way here.
    expect([viewOf(table).x - before.x, viewOf(table).y - before.y]).toEqual([50, 20])
    table.fit()
    reading.state.set({ fingerDraws: true })
    stroke([120, 220], [320, 220], 'touch')
    near(reading.state.get().pointed!.flat(), [200, 400, 600, 400])
  })

  test('beside the sheet, the nearest place on it is taken, and the magnifying glass looks there', () => {
    const reading = createReading(SIZE, () => [])
    const { send, table } = tableFor(reading.hands)
    send('pointerdown', 'pen', [120, 220])
    send('pointermove', 'pen', [1035, 220])
    near(reading.state.get().pointed!.flat(), [200, 400, 2000, 400])
    near(reading.hands.glass(viewOf(table))!, [1020, 220])
  })

  test('two fingers that come after a stroke of the finger leave nothing of it', () => {
    const reading = createReading(SIZE, () => [])
    reading.state.set({ fingerDraws: true })
    const { send } = tableFor(reading.hands)
    send('pointerdown', 'touch', [120, 220], 1)
    send('pointermove', 'touch', [160, 220], 1)
    send('pointerdown', 'touch', [400, 300], 2)
    expect(reading.state.get().pointed).toBeNull()
  })
})

describe('correcting the corners', () => {
  const start: Corners = [[200, 200], [1800, 200], [1800, 800], [200, 800]]

  test('the nearest corner goes as the hand goes, without being covered by it', () => {
    const done: Corners[] = []
    const cropping = createCropping(SIZE, start, (corners) => done.push(corners))
    // Put down 60 pixels away from the first corner, the finger goes 10 to the left and 20 up: 20 and 40 pixels of the photo.
    tableFor(cropping.hands).stroke([180, 180], [170, 160], 'touch')
    near(done[0]!.flat(), [180, 160, 1800, 200, 1800, 800, 200, 800])
  })

  test('a corner stays on the photo, and never crosses the others', () => {
    const cropping = createCropping(SIZE, start, () => {})
    const { stroke } = tableFor(cropping.hands)
    stroke([125, 125], [5, 5])
    near(cropping.state.get().corners[0], [0, 0])
    stroke([25, 25], [1030, 530])
    expect(goesAround(cropping.state.get().corners)).toBe(true)
  })

  test('two fingers enlarge the photo, and the corner that the first one moved goes back', () => {
    const cropping = createCropping(SIZE, start, () => {})
    const { send, table } = tableFor(cropping.hands)
    const { scale } = viewOf(table)
    send('pointerdown', 'touch', [300, 200], 1)
    send('pointermove', 'touch', [310, 200], 1)
    send('pointerdown', 'touch', [500, 200], 2)
    send('pointermove', 'touch', [700, 200], 2)
    expect(cropping.state.get()).toEqual({ corners: start, held: null })
    expect(viewOf(table).scale).toBeGreaterThan(scale * 1.5)
  })
})

describe('lining a sheet up', () => {
  /** The sheet covers 20 × 10 m from the origin. The screen shows just that: 50 pixels for a metre. */
  const placed = { at: [0, 0], rotation: 0, metresPerPixel: 0.01 } as const
  const inPlan = ([x, y]: Point): Spot => [20 + x * 50, 520 - y * 50]
  const box = () => ({ minX: 0, minY: 0, maxX: 20, maxY: 10 })

  test('the first stroke moves the sheet, and a corner of the plan attracts', () => {
    const lining = createLining(SIZE, placed, true, () => [[5, 4]])
    tableFor(lining.hands, box).stroke(inPlan([2, 2]), inPlan([5.1, 4.1]))
    // Let go 0,14 m from the corner, or 7 pixels: it goes to the corner itself, 3 m to the right and 2 m up.
    near([...lining.state.get().placed.at, lining.state.get().placed.rotation], [3, 2, 0])
  })

  test('it moves while it is being pulled, before the hand lets go', () => {
    const lining = createLining(SIZE, placed, true, () => [])
    const { send } = tableFor(lining.hands, box)
    send('pointerdown', 'pen', inPlan([2, 2]))
    send('pointermove', 'pen', inPlan([3, 2]))
    near(lining.state.get().placed.at, [1, 0])
    send('pointercancel', 'pen', inPlan([3, 2]))
    expect(lining.state.get().placed).toEqual(placed)
  })

  test('the second stroke turns it around the first place', () => {
    const lining = createLining(SIZE, placed, true, () => [])
    const { stroke } = tableFor(lining.hands, box)
    stroke(inPlan([2, 2]), inPlan([4, 2]))
    // The sheet is now 2 m further. A place 8 m to the right of the first one goes 8 m above it.
    stroke(inPlan([12, 2]), inPlan([4, 10]))
    const { placed: after, gap, pairs } = lining.state.get()
    expect(pairs).toHaveLength(2)
    expect(after.rotation).toBeCloseTo(90, 6)
    expect(after.metresPerPixel).toBe(0.01)
    expect(gap).toBeCloseTo(0, 6)
    near(toProject(after, SIZE, pairs[0]!.spot), [4, 2])
  })

  test('with a known scale, a difference is shown and not hidden', () => {
    const lining = createLining(SIZE, placed, true, () => [])
    const { stroke } = tableFor(lining.hands, box)
    stroke(inPlan([2, 2]), inPlan([3, 2]))
    // 8 m on the sheet, but 8,40 m in the plan.
    stroke(inPlan([11, 2]), inPlan([11.4, 2]))
    expect(lining.state.get().gap).toBeCloseTo(0.4, 6)
    expect(lining.state.get().placed.metresPerPixel).toBe(0.01)
  })

  test('without a scale, the second place gives it', () => {
    const lining = createLining(SIZE, placed, false, () => [])
    const { stroke } = tableFor(lining.hands, box)
    stroke(inPlan([2, 2]), inPlan([3, 2]))
    stroke(inPlan([11, 2]), inPlan([13, 2]))
    // 800 pixels are now 10 m.
    expect(lining.state.get().placed.metresPerPixel).toBeCloseTo(0.0125, 9)
    lining.restart()
    expect(lining.state.get()).toMatchObject({ placed, pairs: [] })
  })

  test('a typed rotation turns it around the middle of the sheet', () => {
    const lining = createLining(SIZE, placed, true, () => [])
    lining.turn(90)
    near(toProject(lining.state.get().placed, SIZE, [1000, 500]), [10, 5])
  })
})

test('a place that is looked for comes to the middle, three times as large as the whole sheet', () => {
  const reading = createReading(SIZE, () => [])
  const { table } = tableFor(reading.hands)
  // The whole sheet has 1040 − 40 = 1000 pixels for 2000. The place (500, 250) is at 0,5 from the left and 1 − 0,25 = 0,75 from the foot, in thousands. The middle of the screen is at (520, 270).
  table.find(0.5, 0.75)
  const { scale, x, y } = viewOf(table)
  near([scale, x + 0.5 * scale, y - 0.75 * scale], [3 * 500, 520, 270])
})

test('the keys make a figure as it is written on a sheet', () => {
  const typed = (keys: string[]) => keys.reduce(pressed, '')
  expect(typed(['3', ',', '4', '5'])).toBe('3,45')
  expect(typed([',', '8', ','])).toBe('0,8')
  expect(typed(['±', ',', '4', '5'])).toBe('−0,45')
  expect(typed(['5', '±', '±', 'back'])).toBe('')
})
