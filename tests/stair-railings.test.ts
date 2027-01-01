import { describe, expect, test } from 'vitest'
import type { Command, Path, Point } from '../src/core'
import { planDrawing } from '../src/draw'
import { createSolid } from '../src/view/solids'
import { createFloor } from '../src/view/walk'
import { after, done, given, set, unknown } from './core-sample'
import { drawn, segmentsOf, withSettings } from './draw-reading'
import { at, box, element, extent, isClosed, path, pieces, project, shapesOf, topAt, volume } from './shapes-building'

/** 16 risers of 0.1875 m, 7 goings of 0.30 m, a landing of 1.00 m at 1.50 m, and 7 goings of 0.30 m. */
const STAIR = element('stair', 's', {
  name: 'Escalier', path: path([0, 0], [5.2, 0]), width: given(1.2), risers: given(16), from: at('floor'), to: at('above'), thickness: given(0.15),
  landings: [{ at: given(2.1), length: given(1) }],
})
/** 0.90 m high, along the left side of the stair, and 0.80 m further on the floor in front of it. */
const railing = (own: Record<string, unknown> = {}): Command => element('railing', 'r', {
  name: 'Rampe', path: path([-0.8, 0.55], [5.2, 0.55]), base: at('floor'), height: given(0.9), style: 'bars', stair: 's', ...own,
})
const topsOf = (solid: Parameters<typeof topAt>[0], ...places: Point[]) => places.map((place) => topAt(solid, place))
const near = (...values: number[]) => values.map((value) => expect.closeTo(value, 4))

describe('a railing that follows a stair', () => {
  test.each(['bars', 'solid', 'glass'])('made of %s: 0,90 m above the noses, level on the landing and in front of the stair', async (style) => {
    const made = pieces((await shapesOf(STAIR, railing({ style }))).get('r'), style === 'solid' ? 'body' : 'rail')
    expect(made).toHaveLength(1)
    const [solid] = made
    expect(isClosed(solid!)).toBe(true)
    // In front of the stair, up to one going before its first riser.
    expect(topsOf(solid!, [-0.7, 0.55], [-0.31, 0.55])).toEqual(near(0.9, 0.9))
    // On each nose of the first flight: its height plus 0.90 m.
    for (let i = 0; i < 8; i++) expect(topAt(solid!, [0.3 * i + 1e-6, 0.55])).toBeCloseTo((i + 1) * 0.1875 + 0.9, 4)
    // The landing, up to one going before the next riser.
    expect(topsOf(solid!, [2.11, 0.55], [2.5, 0.55], [2.79, 0.55])).toEqual(near(2.4, 2.4, 2.4))
    for (let i = 0; i < 8; i++) expect(topAt(solid!, [3.1 + 0.3 * i - 1e-6, 0.55])).toBeCloseTo((i + 9) * 0.1875 + 0.9, 4)
  })

  test('its handrail has no break', async () => {
    const rail = pieces((await shapesOf(STAIR, railing())).get('r'), 'rail')[0]!
    for (let x = -0.799; x < 5.2; x += 0.01) {
      const step = topAt(rail, [x + 0.001, 0.55])! - topAt(rail, [x, 0.55])!
      // Never steeper than the stair: 0.1875 / 0.30.
      expect(Math.abs(step)).toBeLessThan(0.001 * 0.626)
    }
  })

  test('a solid one goes down to the steps, and not under them', async () => {
    const body = pieces((await shapesOf(STAIR, railing({ style: 'solid' }))).get('r'), 'body')[0]!
    const below = { positions: body.positions.map((value, i) => (i % 3 === 2 ? -value : value)), indices: body.indices.toReversed() }
    // The inside corner of the 4th step is at 3 × 0.30 m, 3 × 0.1875 m high.
    expect([-topAt(below, [-0.5, 0.55])!, -topAt(below, [0.9, 0.55])!, -topAt(below, [2.5, 0.55])!]).toEqual(near(0, 0.5625, 1.5))
    // 0.06 m thick. Level: 0.80 m in front of the stair and 1.00 m of landing. Between the two lines, one riser more along the flights.
    const level = (0.8 + 1) * 0.9 + (2 * 0.3 * 0.1875) / 2
    expect(volume(body)).toBeCloseTo(0.06 * (level + 2 * 2.1 * (0.9 + 0.1875)), 3)
  })

  test('posts and bars are upright and stop under the handrail', async () => {
    const shape = (await shapesOf(STAIR, railing())).get('r')!
    const { z, y } = extent(...shape.pieces)
    expect([z, y]).toEqual([[0, 3.9], [0.525, 0.575]])
  })

  test('without the link, it is level from its base as before', async () => {
    const shape = (await shapesOf(STAIR, railing({ stair: undefined }))).get('r')!
    expect(extent(...shape.pieces).z).toEqual([0, 0.9])
  })
})

describe('around a stair that turns', () => {
  /** Up along x = 0, back along x = 1.30, with one landing at 1.50 m. 7 goings of 0.28 m in each flight, and a well of 0.10 m. */
  const U = element('stair', 's', {
    name: 'Escalier', path: path([0, 0], [0, 2.56], [1.3, 2.56], [1.3, 0]), corners: 'landing', width: given(1.2), risers: given(16),
    from: at('floor'), to: at('above'), thickness: given(0.15),
  })
  /** The line in the well: up beside the first flight, and back beside the second one. */
  const WELL: Path = path([0.63, 0], [0.63, 2], [0.67, 2], [0.67, 0])

  test('the railing of the well follows the first flight, then the landing, then the second flight', async () => {
    const body = pieces((await shapesOf(U, railing({ path: WELL, style: 'solid' }))).get('r'), 'body')[0]!
    expect(isClosed(body)).toBe(true)
    // 0.28 m before the last riser of the first flight, at 1.96 m: one riser less. On the way back, one riser after 1.68 m.
    expect(topsOf(body, [0.605, 0.28], [0.605, 1.68], [0.65, 1.99], [0.695, 1.68], [0.695, 0.28])).toEqual(
      near(2 * 0.1875 + 0.9, 7 * 0.1875 + 0.9, 2.4, 10 * 0.1875 + 0.9, 15 * 0.1875 + 0.9))
  })

  test('the railing outside goes around the landing at one height', async () => {
    const outside = path([-0.55, 0], [-0.55, 3.11], [1.85, 3.11], [1.85, 0])
    const rail = pieces((await shapesOf(U, railing({ path: outside }))).get('r'), 'rail')[0]!
    expect(topsOf(rail, [-0.55, 2.2], [0.65, 3.11], [1.85, 2.5])).toEqual(near(2.4, 2.4, 2.4))
    expect(topsOf(rail, [-0.55, 0.28], [1.85, 0.28])).toEqual(near(2 * 0.1875 + 0.9, 15 * 0.1875 + 0.9))
  })

  test('written from the top, it is the same railing', async () => {
    const back = { points: WELL.points.toReversed() }
    const [one, other] = [WELL, back].map(async (line) => pieces((await shapesOf(U, railing({ path: line, style: 'solid' }))).get('r'), 'body')[0]!)
    expect(volume(await one!)).toBeCloseTo(volume(await other!), 4)
  })

  test('steps that turn around the corner lift it evenly', async () => {
    // 2.00 m and 2.00 m, without a landing: 17 risers on 16 goings of 0.25 m, 0.17647 m each. The outside edge at the corner is at 2.00 m.
    const turning = element('stair', 's', {
      name: 'Escalier', path: path([0, 0], [2, 0], [2, 2]), width: given(1.2), risers: given(17), from: at('floor'), to: at('above'), thickness: given(0.15),
    })
    const body = pieces((await shapesOf(turning, railing({ path: path([0, -0.57], [2.57, -0.57], [2.57, 2]), style: 'solid' }))).get('r'), 'body')[0]!
    const riser = 3 / 17
    // At the corner 8 goings are behind, so 9 risers.
    const expected = [3, 9, 15].map((risers) => expect.closeTo(risers * riser + 0.9, 3))
    expect(topsOf(body, [0.5, -0.57], [2.57, -0.57], [2.57, 1.5])).toEqual(expected)
    expect(isClosed(body)).toBe(true)
  })

  test('along a curve, both railings rise evenly', async () => {
    // A half circle of 2 m, so 6.283 m long: 16 risers, and 15 goings of 12° each.
    const curved = element('stair', 's', {
      name: 'Escalier', path: { points: [[2, 0], [-2, 0]], bulges: { 0: 1 } }, width: given(1.2), risers: given(16), from: at('floor'), to: at('above'), thickness: given(0.15),
    })
    const along = (radius: number) => railing({ path: { points: [[radius, 0], [-radius, 0]], bulges: { 0: 1 } }, style: 'solid' })
    for (const radius of [1.35, 1.45, 2.55, 2.65]) {
      const made = pieces((await shapesOf(curved, along(radius))).get('r'), 'body')
      expect(made.every(isClosed)).toBe(true)
      for (let i = 0; i < 15; i++) {
        const turned = -((i + 0.5) * Math.PI) / 15
        // Halfway between two risers, half a riser over the lower one.
        expect(Math.abs(topAt(made[0]!, [radius * Math.cos(turned), radius * Math.sin(turned)])! - ((i + 1.5) * 0.1875 + 0.9))).toBeLessThan(0.02)
      }
    }
  })

  test('the visitor goes up between the two railings', async () => {
    const outside = railing({ id: 'o', path: path([-0.57, 0], [-0.57, 3.13], [1.87, 3.13], [1.87, 0]) })
    const shapes = await shapesOf(U, railing({ path: WELL }), outside,
      element('slab', 'deck', { outline: box(-1, -2, 3, 0), holes: [], assembly: 'deck', top: at('above') }))
    const solids = [...shapes.values()].map(createSolid)
    const floor = createFloor(() => solids)
    let place = floor.walk([0, -0.5, 0], 0, 3.06)
    expect(place).toEqual(near(0, 2.56, 1.5))
    // Nothing falls over the edge: the railing of the landing stops the visitor 0.20 m before it.
    expect(floor.walk(place, 0, 2)[1]).toBeLessThan(3.13 - 0.2)
    place = floor.walk(place, 1.3, 0)
    expect(floor.walk(place, 0, -3.56)).toEqual(near(1.3, -1, 3))
  })
})

describe('what it waits for', () => {
  const messageOf = async (...commands: Command[]) => (await shapesOf(...commands)).get('r')!.incomplete
  const waiting = (own: Record<string, unknown>) => element('stair', 's', {
    name: 'Escalier', path: path([0, 0], [5.2, 0]), width: given(1.2), risers: given(16), from: at('floor'), to: at('above'), thickness: given(0.15), ...own,
  })

  test('is a value of its stair', async () => {
    expect(await messageOf(waiting({ risers: unknown }), railing())).toEqual([
      "Le garde-corps « Rampe » n'a pas encore de volume : il manque le nombre de contremarches de l'escalier « Escalier ».",
    ])
  })

  test('is not the thickness of its stair, which it does not touch', async () => {
    expect(await messageOf(waiting({ thickness: unknown }), railing())).toEqual([])
  })

  test('is a stair with steps', async () => {
    expect(await messageOf(waiting({ risers: given(1) }), railing())).toEqual([
      "Le garde-corps « Rampe » n'a pas encore de volume : l'escalier « Escalier » n'a pas de marches.",
    ])
  })
})

describe('on the plans', () => {
  const house = withSettings(project(STAIR, railing()))
  const along = (segments: ReturnType<typeof segmentsOf>) => segments.filter(([a, b]) => [a, b].every(([, y]) => Math.abs(y - 0.575) < 1e-5))
  const ends = (segments: ReturnType<typeof segmentsOf>) => {
    const xs = along(segments).flatMap((segment) => segment.map(([x]) => x))
    return [Math.min(...xs), Math.max(...xs)]
  }

  test('of its own storey, it is cut where the stair is', () => {
    // 1.20 m high: 6.4 risers of 0.1875 m, so 1.92 m from the start.
    const plan = drawn(planDrawing(house, 'ground'))
    expect(ends(segmentsOf(plan, 'edge'))).toEqual(near(-0.8, 1.92))
    expect(ends(segmentsOf(plan, 'above'))).toEqual(near(1.92, 5.2))
  })

  test('of the storey above, it is seen along the steps and not on the floor below', () => {
    expect(ends(segmentsOf(drawn(planDrawing(house, 'first')), 'edge'))).toEqual(near(-0.3, 5.2))
  })

  test('of the storey above, the plan changes with it', () => {
    expect(done(house, [set('r', ['style'], 'solid')]).changed).toEqual(expect.arrayContaining(['plan:ground', 'plan:first', 'solid:r']))
  })

  test('is in the style of what is missing while its stair has no steps', () => {
    const plan = drawn(planDrawing(after(house, [set('s', ['risers'], unknown)]), 'ground'))
    expect(ends(segmentsOf(plan, 'incomplete'))).toEqual(near(-0.8, 5.2))
  })
})
