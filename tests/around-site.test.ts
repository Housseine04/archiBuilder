import { describe, expect, test } from 'vitest'
import { PIN } from '../src/app/around/constants'
import { above, carriedChart, fromChart, tilesIn, toChart } from '../src/app/around/chart-view'
import { turned, type Placing } from '../src/app/around/placing'
import { createSiteHand, type Over, type SiteShown } from '../src/app/around/site-hand'
import { axesOf, handleAt, handlesOf, heldOf, type Part } from '../src/app/around/site-shaping'
import { listen } from '../src/app/draft/hands'
import type { Spot, View } from '../src/app/draft/view'
import { fromProject } from '../src/around/frame'
import { fromSquare, toSquare } from '../src/around/read/tiles'
import { createSession } from '../src/core'
import type { Point, SiteOutline } from '../src/core/types'
import { sampleVilla } from '../src/samples/villa'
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
  const shown: SiteShown = { extract, around: around(), footprint: [{ outer: box(0, 0, 10, 6), holes: [] }], placement: { at: [-5, -3], north: 90 }, selected: null, part: null, tool: null, height: null, isOpen: false, ...own }
  let view: View = { x: 400, y: 300, scale: 5 }
  let isFree = false
  const told = {
    placed: [] as Placing[], selected: [] as Array<string | null>, parts: [] as Array<Part | null>, seen: [] as Array<Placing | null>,
    run: [] as string[], refused: [] as string[], added: [] as string[],
  }
  const session = createSession(sampleVilla())
  session.run([{ do: 'settings', field: ['around'], to: shown.around }], { author: 'architect', label: 'Alentours' })
  const hand = createSiteHand({ shown: () => shown, view: () => view, size: () => ({ width: 800, height: 600 }), isFree: () => isFree }, {
    place: (placing) => told.placed.push(placing), placing: (placing) => told.seen.push(placing), look: (next) => { view = next },
    select(id, part) {
      told.selected.push(id)
      told.parts.push(part)
      Object.assign(shown, { selected: id, part })
    },
    // What the desk does: the project changes, and the plan is shown again.
    run(label, commands) {
      const result = session.run(commands, { author: 'architect', label })
      if (!result.ok) return result.reason
      told.run.push(label)
      shown.around = session.project.settings.around!
      return null
    },
    refuse: (reason) => told.refused.push(reason), drawing: () => undefined, paint: () => undefined,
    added(id) {
      told.added.push(id)
      Object.assign(shown, { tool: null, selected: id, part: null })
    },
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
    told, hand, session, shown, view: () => view, free: () => { isFree = true },
    own: () => shown.around.own ?? {},
    changes: () => shown.around.corrections,
    undo() {
      session.undo()
      shown.around = session.project.settings.around!
    },
    /** Two fingers that go from one pair of places to another. */
    pinch(from: [Point, Point], to: [Point, Point]) {
      from.forEach((place, id) => event('pointerdown', at(place), 'touch', id + 1))
      to.forEach((place, id) => event('pointermove', at(place), 'touch', id + 1))
      to.forEach((place, id) => event('pointerup', at(place), 'touch', id + 1))
    },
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

/** A shop of 10 × 8 m north-east of the building, a hall with the real faces of its roof, and a tree. */
const street = () => town({
  neighbours: [
    neighbour('shop', box(20, 10, 10, 8), { height: 9 }),
    neighbour('hall', box(40, 10, 10, 8), { height: 9, volume: { points: new Float64Array([40, 10, 35, 50, 10, 35, 50, 18, 35, 40, 18, 35, 40, 14, 39, 50, 14, 39]), faces: [[0, 1, 5, 4], [1, 2, 5], [2, 3, 4, 5], [3, 0, 4]] } }),
  ],
  trees: [{ id: 'lime', at: [0, 30], height: null }],
})
const handles = (over: Over) => over.overlay.flatMap((one) => (one.kind === 'handle' ? [one] : []))

describe('a neighbour under the hand', () => {
  test('a touch selects it and changes nothing: its corners and its sides can then be taken', () => {
    const { stroke, told, hand } = site({ extract: street() })
    stroke([[25, 14]], 'touch')
    expect(told.selected).toEqual(['shop'])
    expect(told.run).toEqual([])
    expect(handles(hand.over()).map(({ shape }) => shape)).toEqual(['point', 'point', 'point', 'point', 'side', 'side', 'side', 'side'])
  })

  test('sides that are too short on the screen have no handle between those of their corners', () => {
    // 5 m at 5 pixels for a metre: 25 pixels.
    const { hand } = site({ selected: 'small' })
    expect(handles(hand.over()).map(({ shape }) => shape)).toEqual(['point', 'point', 'point', 'point'])
  })

  test('a finger pulls a corner: one step, that one undo takes back', () => {
    const { stroke, told, changes, undo } = site({ extract: street(), selected: 'shop' })
    stroke([[30, 18], [31, 19], [33, 21]], 'touch')
    expect(told.run).toEqual(['Angle du voisin déplacé'])
    expect(changes()).toEqual({ shop: { outline: [{ outer: [[20, 10], [30, 10], [33, 21], [20, 18]], holes: [] }] } })
    // The corner that was pulled is the one whose figures are shown.
    expect(told.parts.at(-1)).toEqual({ kind: 'corner', at: { part: 0, ring: 0, corner: 2 } })
    undo()
    expect(changes()).toEqual({})
  })

  test('a finger takes a handle from 22 pixels away, and the hand stays as far from the corner as it was', () => {
    const { stroke, changes } = site({ extract: street(), selected: 'shop' })
    // 4 m, 20 pixels, east of the corner at 30 / 18.
    stroke([[34, 18], [36, 19], [37, 21]], 'touch')
    expect(changes().shop!.outline![0]!.outer[2]).toEqual([33, 21])
  })

  test('further away, a finger slides the plan', () => {
    const { stroke, told, view } = site({ extract: street(), selected: 'shop' })
    stroke([[36, 18], [38, 18], [46, 18]], 'touch')
    expect(told.run).toEqual([])
    expect(view().x).toBe(450)
  })

  test('a touch never moves anything, even when the finger trembles: it chooses the corner or the side', () => {
    const { stroke, told, changes } = site({ extract: street(), selected: 'shop' })
    stroke([[30, 18], [30.6, 18.4], [31, 18.8]], 'touch')
    stroke([[25, 18], [25.2, 18.1]], 'pen')
    expect(told.run).toEqual([])
    expect(changes()).toEqual({})
    expect(told.parts).toEqual([{ kind: 'corner', at: { part: 0, ring: 0, corner: 2 } }, { kind: 'side', at: { part: 0, ring: 0, corner: 2 } }])
  })

  test('a side too short for a handle is chosen by a touch on it, and let go by another', () => {
    const { stroke, told } = site({ selected: 'small' })
    // The east side of 5 m, touched half a metre inside. Its ends are 2,55 m away, 13 pixels: further than the Pencil reaches.
    stroke([[-35.5, -37.5]], 'pen')
    expect(told.parts.at(-1)).toEqual({ kind: 'side', at: { part: 0, ring: 0, corner: 1 } })
    stroke([[-35.5, -37.5]], 'pen')
    expect(told.parts.at(-1)).toBeNull()
    expect(told.run).toEqual([])
  })

  test('a side that is pulled stays parallel to itself, and shows its length', () => {
    const { stroke, told, changes, hand } = site({ extract: street(), selected: 'shop' })
    stroke([[25, 18], [25, 19], [27, 21]])
    expect(told.run).toEqual(['Côté du voisin déplacé'])
    expect(changes().shop!.outline![0]!.outer).toEqual([[20, 10], [30, 10], [30, 21], [20, 21]])
    const { overlay, entries } = hand.over()
    expect(entries).toEqual([{ field: 'side', label: 'Longueur du côté', unit: 'm', value: 10 }])
    expect(overlay.find((one) => one.kind === 'measure')).toMatchObject({ value: 10, field: 'side' })
  })

  test('a corner stops on the corner of another neighbour, unless Alt is held', () => {
    const helped = site({ extract: street(), selected: 'shop' })
    // The hall begins at 40 / 18: the hand lets go 0,6 m from it.
    helped.stroke([[30, 18], [35, 18], [39.5, 18.3]])
    expect(helped.changes().shop!.outline![0]!.outer[2]).toEqual([40, 18])
    const alone = site({ extract: street(), selected: 'shop' })
    alone.free()
    alone.stroke([[30, 18], [35, 18], [39.5, 18.3]])
    expect(alone.changes().shop!.outline![0]!.outer[2]).toEqual([39.5, 18.3])
  })

  test('taken inside, the whole neighbour moves, and one with real faces keeps them', () => {
    const { stroke, told, changes } = site({ extract: street(), selected: 'hall' })
    stroke([[45, 14], [46, 14], [48, 11]])
    expect(told.run).toEqual(['Voisin déplacé'])
    expect(changes()).toEqual({ hall: { moved: [3, -3] } })
  })

  test('an outline that would cross itself is refused in the words of the core, and nothing changes', () => {
    const { stroke, told, changes } = site({ extract: street(), selected: 'shop' })
    // Pulled through the south side.
    stroke([[30, 18], [25, 12], [25, 5]])
    expect(told.refused).toEqual(['Contour : il se croise lui-même.'])
    expect(told.run).toEqual([])
    expect(changes()).toEqual({})
  })

  test('a corner pulled across the whole outline is still the chosen one, though the outline is kept the other way round', () => {
    const { stroke, told, changes } = site({ extract: street(), selected: 'shop' })
    // The north-west corner, far to the south-east, past the three others.
    stroke([[20, 18], [30, 8], [40.3, 0.4]])
    expect(told.run).toEqual(['Angle du voisin déplacé'])
    const { outer } = changes().shop!.outline![0]!
    const chosen = told.parts.at(-1)!
    expect(chosen.kind).toBe('corner')
    expect(Math.hypot(outer[chosen.at.corner]![0] - 40.3, outer[chosen.at.corner]![1] - 0.4)).toBeLessThan(1.01)
    expect(chosen.at.corner).not.toBe(3)
  })

  test('a corner let go beside the plan, over the figures, stays at its edge and in sight', () => {
    const { stroke, changes } = site({ extract: street(), selected: 'shop' })
    // The plan shows 80 m to the east of its middle. The hand goes on 40 m further.
    stroke([[30, 18], [60, 20], [120, 20.2]], 'touch')
    const [east] = changes().shop!.outline![0]!.outer[2]!
    expect(east).toBeGreaterThan(78)
    expect(east).toBeLessThanOrEqual(80)
  })

  test('two fingers still slide and pinch the plan while a neighbour is selected', () => {
    const { pinch, told, view, changes } = site({ extract: street(), selected: 'shop' })
    // The first finger lands on a corner.
    pinch([[30, 18], [20, 10]], [[40, 26], [10, 2]])
    expect(told.run).toEqual([])
    expect(changes()).toEqual({})
    expect(view().scale).toBeGreaterThan(5)
  })

  test('a tree that is selected follows the finger', () => {
    const { stroke, told, changes } = site({ extract: street(), selected: 'lime' })
    stroke([[0.5, 30.5], [2, 31], [3, 32]], 'touch')
    expect(told.run).toEqual(['Arbre déplacé'])
    expect(changes()).toEqual({ lime: { moved: [2.5, 1.5] } })
  })

  test('a hidden neighbour has no handle and does not move', () => {
    const { stroke, told, hand } = site({ extract: street(), selected: 'shop', around: around({ corrections: { shop: { hidden: true } } }) })
    expect(hand.over().overlay).toEqual([])
    stroke([[30, 18], [33, 21]])
    expect(told.run).toEqual([])
  })
})

describe('what the maps do not have', () => {
  test('touches put the corners of a building down, and the first one touched again closes it: one step', () => {
    const { stroke, told, own, undo } = site({ extract: street(), tool: 'building' })
    for (const corner of [[-30, 20], [-20, 20], [-20, 28], [-30, 28]] as Point[]) stroke([corner], 'touch')
    expect(told.run).toEqual([])
    // 3 m, 15 pixels, from the first corner.
    stroke([[-30, 23]], 'touch')
    expect(told.run).toEqual(['Bâtiment ajouté'])
    const [id] = told.added
    expect(id).toMatch(/^a-/)
    expect(own()).toEqual({ [id!]: { outline: [{ outer: [[-30, 20], [-20, 20], [-20, 28], [-30, 28]], holes: [] }] } })
    undo()
    expect(own()).toEqual({})
  })

  test('its height goes with it when it was given before the outline was closed, and stays unknown otherwise', () => {
    const { stroke, told, own } = site({ extract: street(), tool: 'building', height: 7.5 })
    for (const corner of [[-30, 20], [-20, 20], [-20, 28], [-30, 20]] as Point[]) stroke([corner])
    expect(own()[told.added[0]!]).toEqual({ outline: [{ outer: [[-30, 20], [-20, 20], [-20, 28]], holes: [] }], height: 7.5 })
  })

  test('the Pencil draws a rectangle in one stroke, along the walls of the building of the project', () => {
    const { stroke, told, own } = site({ extract: street(), tool: 'building' })
    stroke([[-30, 20], [-25, 22], [-20, 28]])
    expect(told.run).toEqual(['Bâtiment ajouté'])
    expect(own()[told.added[0]!]).toEqual({ outline: [{ outer: [[-30, 20], [-20, 20], [-20, 28], [-30, 28]], holes: [] }] })
  })

  test('a finger that slides the plan puts no corner down, and a length can be typed for the last side', () => {
    const { stroke, hand, view } = site({ extract: street(), tool: 'building' })
    stroke([[-30, 20]], 'touch')
    stroke([[-20, 20.2]], 'touch')
    stroke([[-10, 0], [-8, 0], [0, 0]], 'touch')
    expect(view().x).toBe(450)
    expect(hand.over().entries.map(({ label, value }) => [label, value])).toEqual([['Longueur', 10], ['Angle', 0]])
    expect(hand.type('length', 12.5)).toBeNull()
    expect(hand.over().entries[0]!.value).toBe(12.5)
    expect(hand.back()).toBe(true)
    expect(hand.over().entries).toEqual([])
  })

  test('two corners are not a building: the core says why, and the corners stay to go on', () => {
    const { stroke, hand, told } = site({ extract: street(), tool: 'building' })
    stroke([[-30, 20]], 'touch')
    stroke([[-20, 20]], 'touch')
    hand.close()
    expect(told.refused).toHaveLength(1)
    expect(told.refused[0]).toMatch(/^Contour : /)
    expect(told.added).toEqual([])
    expect(hand.back()).toBe(true)
  })

  test('a touch plants a tree, without a height', () => {
    const { stroke, told, own } = site({ extract: street(), tool: 'tree' })
    stroke([[-12.004, 22.5]], 'touch')
    expect(told.run).toEqual(['Arbre ajouté'])
    expect(own()).toEqual({ [told.added[0]!]: { at: [-12, 22.5] } })
  })

  test('outside the circle of the maps nothing is added', () => {
    const { stroke, told, view } = site({ extract: street(), tool: 'tree' })
    stroke([[-60, 0], [-40, 0], [60, 0]])
    expect(view().x).toBe(1000)
    // The plan was slid by 120 m: the same place on the glass is now 60 − 120 − 300 m west of the circle.
    stroke([[-361, 0]])
    expect(told.refused).toEqual(['Hors de la zone relevée : les cartes ne vont pas plus loin.'])
    expect(told.added).toEqual([])
  })
})

describe('what holds the hand on the plan of the site', () => {
  const shop: SiteOutline = [{ outer: box(20, 10, 10, 8), holes: [] }]

  test('a side shorter than what was asked has no handle of its own, and a corner is taken before a side', () => {
    const all = handlesOf(shop, 9)
    expect(all.map(({ part }) => `${part.kind} ${part.at.corner}`)).toEqual(['corner 0', 'corner 1', 'corner 2', 'corner 3', 'side 0', 'side 2'])
    expect(all[4]!.at).toEqual([25, 10])
    expect(handleAt(all, [27.5, 10], 3)?.part).toEqual({ kind: 'corner', at: { part: 0, ring: 0, corner: 1 } })
    expect(handleAt(all, [27, 10], 3)?.part.kind).toBe('side')
    expect(handleAt(all, [25, 14], 3)).toBeUndefined()
  })

  test('the neighbours that are shown nearby and the building hold it, a hidden one does not', () => {
    const building = [{ outer: box(-5, -3, 10, 6), holes: [] }]
    const held = heldOf(street(), around({ corrections: { hall: { hidden: true } } }), building, [25, 14], [[1, 0], [0, 1]])
    expect(held.corners).toHaveLength(8)
    expect(new Set(held.corners.map(({ owner }) => owner))).toEqual(new Set(['shop', '*']))
    expect(held.edges).toHaveLength(8)
    // 200 m further, nothing of them is near.
    expect(heldOf(street(), around(), building, [225, 14], [[1, 0], [0, 1]]).corners).toEqual([])
  })

  test('lengths follow the longest side of what is changed', () => {
    const [[x, y]] = axesOf([{ outer: slanted }])
    expect([Math.abs(x), Math.abs(y)]).toEqual([expect.closeTo(Math.cos(0.3)), expect.closeTo(Math.sin(0.3))])
    expect(axesOf([])).toEqual([[1, 0], [0, 1]])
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
