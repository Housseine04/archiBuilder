import { describe, expect, test } from 'vitest'
import { PIN } from '../src/app/around/constants'
import { above, carriedChart, fromChart, tilesIn, toChart } from '../src/app/around/chart-view'
import { turned, type Placing } from '../src/app/around/placing'
import { createSiteHand, type SiteShown } from '../src/app/around/site-hand'
import { listen } from '../src/app/draft/hands'
import type { Spot, View } from '../src/app/draft/view'
import { fromProject } from '../src/around/frame'
import { fromSquare, toSquare } from '../src/around/read/tiles'
import type { Point } from '../src/core/types'
import { around, box, neighbour, town } from './around-town'

/** A house of 12 × 8 m whose walls go 0,3 rad to the left of east. */
const slanted = box(0, 0, 12, 8).map(([x, y]): Point => [14 + x * Math.cos(0.3) - y * Math.sin(0.3), x * Math.sin(0.3) + y * Math.cos(0.3)])

/** A plan of 800 × 600 pixels at 5 pixels for a metre, with the centre of the extract in the middle, and the hands that touch it. */
function site(own: Partial<SiteShown> = {}) {
  const extract = own.extract ?? town({
    neighbours: [neighbour('slanted', slanted), neighbour('small', box(-40, -40, 5, 5)), neighbour('large', box(-50, -50, 20, 20))],
    trees: [{ id: 'tree', at: [0, -40], height: null }],
  })
  // A house of 10 × 6 m whose corner is the origin of its project.
  const shown: SiteShown = { extract, around: around(), footprint: [{ outer: box(0, 0, 10, 6), holes: [] }], placement: { at: [-5, -3], north: 90 }, selected: null, isOpen: false, ...own }
  let view: View = { x: 400, y: 300, scale: 5 }
  let isFree = false
  const told = { placed: [] as Placing[], selected: [] as Array<string | null>, seen: [] as Array<Placing | null> }
  const hand = createSiteHand({ shown: () => shown, view: () => view, size: () => ({ width: 800, height: 600 }), isFree: () => isFree }, {
    place: (placing) => told.placed.push(placing), select: (id) => told.selected.push(id), placing: (placing) => told.seen.push(placing), look: (next) => { view = next },
  })
  const plan = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ left: 0, top: 0 }), focus: () => undefined, setPointerCapture: () => undefined })
  Object.assign(globalThis, { window: new EventTarget(), document: new EventTarget() })
  listen(plan as unknown as HTMLElement, hand)
  const event = (type: string, [x, y]: Spot, pointerType: string, id: number) => {
    plan.dispatchEvent(Object.assign(new Event(type), { pointerId: id, pointerType, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, width: 10, height: 10 }))
  }
  /** Places in metres, east and north of the centre. */
  const at = ([x, y]: Point): Spot => [view.x + x * view.scale, view.y - y * view.scale]
  return {
    told, view: () => view, free: () => { isFree = true },
    stroke(places: Point[], tip = 'pen', isLost = false) {
      const spots = places.map(at)
      event('pointerdown', spots[0]!, tip, 1)
      for (const spot of spots.slice(1)) event('pointermove', spot, tip, 1)
      event(isLost ? 'pointercancel' : 'pointerup', spots.at(-1)!, tip, 1)
    },
  }
}

describe('the plan of the site under the Pencil', () => {
  test('a stroke on the building moves it by what the hand did, to the centimetre, and shows how far before it lets go', () => {
    const { stroke, told } = site()
    stroke([[0, 0], [1, 1], [3, 4]])
    expect(told.placed).toHaveLength(1)
    // From −5, −3 by 3 m to the east and 4 m to the north: 5 m.
    expect(told.placed[0]!.to).toEqual({ at: [-2, 1], north: 90 })
    expect(told.seen.at(-2)!.moved).toBeCloseTo(5)
    expect(told.seen.at(-1)).toBeNull()
  })

  test('the ring turns it around its middle', () => {
    const { stroke, told } = site({ extract: town() })
    // The ring is 44 pixels, 8,80 m, above the wall at 3 m: at 11,80 m. Carried a quarter turn to the right.
    stroke([[0, 11.8], [8, 8], [11.8, 0]])
    const [{ to, turned: by, grip }] = told.placed as [Placing]
    expect(grip).toBe('turn')
    expect(by).toBeCloseTo(-90)
    // What was up on the plans now points to the east: on the plans, north is to the left.
    expect(to.north).toBeCloseTo(180)
    const [x, y] = fromProject(to.at, to.north)([5, 3])
    expect([x, y].map((v) => Math.round(v * 1000) / 1000 + 0)).toEqual([0, 0])
  })

  test('the turn stops along the wall of a neighbour, unless the architect refuses', () => {
    // The wall goes 0,3 rad = 17,19° to the left of east. The hand stops at 16,5°.
    const angle = ((90 + 16.5) * Math.PI) / 180
    const path: Point[] = [[0, 11.8], [11.8 * Math.cos(angle), 11.8 * Math.sin(angle)]]
    const helped = site()
    helped.stroke(path)
    expect(helped.told.placed[0]!.to.north).toBeCloseTo(90 - 17.189, 2)
    expect(helped.told.placed[0]!.along).not.toBeNull()
    const alone = site()
    alone.free()
    alone.stroke(path)
    expect(alone.told.placed[0]!.to.north).toBeCloseTo(90 - 16.5, 6)
  })

  test('a stroke anywhere else slides the plan, and changes nothing', () => {
    const { stroke, told, view } = site()
    stroke([[60, 20], [70, 25]])
    expect(told.placed).toEqual([])
    expect(view()).toEqual({ x: 450, y: 275, scale: 5 })
  })

  test('a finger on the building only slides the plan: it can rest on the glass', () => {
    const { stroke, told } = site()
    stroke([[0, 0], [5, 0], [10, 0]], 'touch')
    expect(told.placed).toEqual([])
  })

  test('a stroke that the system takes away leaves the building where it was', () => {
    const { stroke, told } = site()
    stroke([[0, 0], [5, 5]], 'pen', true)
    expect(told.placed).toEqual([])
    expect(told.seen.at(-1)).toBeNull()
  })

  test('a touch points to a neighbour, the smallest where two lie on each other, or to a tree', () => {
    const { stroke, told } = site()
    stroke([[-38, -38]])
    stroke([[-33, -48]])
    stroke([[60, 60]])
    expect(told.selected).toEqual(['small', 'large', null])
    const fingers = site()
    fingers.stroke([[0.5, -40]], 'touch')
    expect(fingers.told.selected).toEqual(['tree'])
  })

  test('a hand that rests just after the Pencil points to nothing', () => {
    const { stroke, told } = site()
    stroke([[60, 60]])
    stroke([[0.5, -40]], 'touch')
    expect(told.selected).toEqual([null])
  })
})

test('an angle typed for the north turns the building around its middle', () => {
  const footprint = [{ outer: box(0, 0, 10, 6), holes: [] }]
  const to = turned(footprint, { at: [-5, -3], north: 90 }, 450 - 90)
  expect(to.north).toBe(0)
  // North is along +x: the corner that was 5 m west and 3 m south of the middle is now 3 m east and 5 m south.
  expect(to.at[0]).toBeCloseTo(3)
  expect(to.at[1]).toBeCloseTo(-5)
})

describe('the plan for the pin', () => {
  const size = { width: 800, height: 600 }
  const view = { at: toSquare({ latitude: 50.8467, longitude: 4.3525 }), zoom: 16 }

  test('a touch gives the place that is under it', () => {
    // At zoom 16 one pixel is 40 075 017 m × cos(50,8467°) ÷ (256 × 65 536) = 1,508 m. 100 pixels up: 151 m, or 0,001356° of latitude.
    const { latitude, longitude } = fromSquare(fromChart(view, size, [400, 200]) as [number, number])
    expect(latitude).toBeCloseTo(50.8467 + 0.001356, 5)
    expect(longitude).toBeCloseTo(4.3525, 9)
    expect(PIN.height).toBeGreaterThan(20)
  })

  test('a pinch keeps what is between the fingers', () => {
    const before = fromChart(view, size, [200, 100])
    const after = carriedChart(view, size, [200, 100], [260, 90], 2)
    expect(after.zoom).toBe(17)
    expect(toChart(after, size, before).map((v) => Math.round(v * 1000) / 1000)).toEqual([260, 90])
  })

  test('a screen never asks more than twelve squares', () => {
    for (let zoom = 6.5; zoom <= 19; zoom += 0.25) expect(tilesIn({ ...view, zoom }, size).length).toBeLessThanOrEqual(12)
    expect(tilesIn(view, size)[0]).toEqual({ zoom: 14, column: 8390, row: 5496 })
    expect(above({ zoom: 14, column: 8390, row: 5496 })[0]).toEqual({ zoom: 12, column: 2097, row: 1374 })
  })
})
