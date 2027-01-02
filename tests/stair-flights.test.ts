import { describe, expect, test } from 'vitest'
import { outputs } from '../src/core'
import type { Command, Path } from '../src/core'
import { planDrawing, sectionDrawing } from '../src/draw'
import { analyse } from '../src/project'
import { createShaper } from '../src/shapes'
import { createSolid } from '../src/view/solids'
import { createFloor } from '../src/view/walk'
import { add, after, given, set, unknown } from './core-sample'
import { drawn, segmentsOf, withSettings, type Dot } from './draw-reading'
import { at, box, element, extent, isClosed, path, project, shapesOf, topAt, volume } from './shapes-building'

/** 16 risers for 3.00 m, so 0.1875 m each, 1.20 m wide on a waist of 0.15 m. */
const stair = (line: Path, own: Record<string, unknown> = {}): Command => element('stair', 's', {
  name: 'Escalier', path: line, width: given(1.2), risers: given(16), from: at('floor'), to: at('above'), thickness: given(0.15), ...own,
})
const landing = (from: number, length: number) => ({ at: given(from), length: given(length) })
/** 5.20 m less a landing of 1.00 m leaves 4.20 m: 7 goings of 0.30 m before it, and as many after. */
const STRAIGHT = stair(path([0, 0], [5.2, 0]), { landings: [landing(2.1, 1)] })
const solidOf = async (...commands: Command[]) => (await shapesOf(...commands)).get('s')!.pieces[0]!
const textOf = (...commands: Command[]) => analyse(project(...commands)).warnings.map(({ text }) => text).join('\n')

describe('a straight flight with a landing', () => {
  test('climbs 8 risers, is flat for 1,00 m, and climbs 8 more', async () => {
    const solid = await solidOf(STRAIGHT)
    for (let i = 0; i < 7; i++) {
      for (const aside of [0.01, 0.29]) {
        expect(topAt(solid, [0.3 * i + aside, 0.5])).toBeCloseTo((i + 1) * 0.1875, 5)
        expect(topAt(solid, [3.1 + 0.3 * i + aside, -0.5])).toBeCloseTo((i + 9) * 0.1875, 5)
      }
    }
    for (const x of [2.11, 2.6, 3.09]) expect(topAt(solid, [x, 0.55])).toBeCloseTo(1.5, 5)
    expect(extent(solid)).toEqual({ x: [0, 5.2], y: [-0.6, 0.6], z: [0, 2.8125] })
  })

  test('is one closed volume', async () => {
    const solid = await solidOf(STRAIGHT)
    expect(isClosed(solid)).toBe(true)
    // Slope √(0.30² + 0.1875²) = 0.35377 m for 0.30 m: the waist of 0.15 m is 0.17689 m high.
    const waist = 0.17689
    const steps = (7 * 0.3 * 0.1875) / 2
    // Less what would be under the floor. The waist meets the underside of the landing 0.1875 + 0.17689 − 0.15 = 0.21439 m higher.
    const first = steps + waist * 2.1 - (waist ** 2 * 1.6) / 2 + (0.21439 ** 2 * 1.6) / 2
    // Less what would be under the landing, 0.17689 − 0.15 = 0.02689 m high at its first riser.
    const second = steps + waist * 2.1 - (0.02689 ** 2 * 1.6) / 2
    expect(volume(solid)).toBeCloseTo(1.2 * (first + second + 1 * 0.15), 3)
  })

  test('is walked up, over the landing, to the floor above', async () => {
    const shapes = await shapesOf(STRAIGHT, element('slab', 'deck', { outline: box(5.2, -2, 8, 2), holes: [], assembly: 'deck', top: at('above') }))
    const floor = createFloor(() => [...shapes.values()].map(createSolid))
    const halfway = floor.walk([-0.5, 0, 0], 3.1, 0)
    expect(halfway).toEqual([2.6, 0, 1.5].map((value) => expect.closeTo(value, 3)))
    expect(floor.walk(halfway, 3.4, 0)).toEqual([6, 0, 3].map((value) => expect.closeTo(value, 3)))
  })

  test('has one landing as well when the line is written backwards, or its landings in another order', async () => {
    const landings = [landing(1.2, 0.9), landing(3.3, 0.9)]
    // 5.40 − 1.80 = 3.60 m: 1.20 m in each flight, for 5, 5 and 5 risers: 4 goings of 0.30 m.
    const line = path([0, 0], [5.4, 0])
    const [one, other] = [await solidOf(stair(line, { risers: given(15), landings })), await solidOf(stair(line, { risers: given(15), landings: landings.toReversed() }))]
    expect(one.positions).toEqual(other.positions)
    expect([topAt(one, [1.6, 0]), topAt(one, [3.7, 0]), topAt(one, [5.3, 0])]).toEqual([1, 2, 2.8].map((value) => expect.closeTo(value, 5)))
    expect(isClosed(one)).toBe(true)
  })

})

describe('landings elsewhere', () => {
  test('on a curve: the steps and the landing follow it', async () => {
    // A half circle of 2 m, so 6.283 m long. The landing is 1.00 m long in its middle: it ends 0.25 rad from the middle on each side.
    const solid = await solidOf(stair({ points: [[2, 0], [-2, 0]], bulges: { 0: 1 } }, { landings: [landing(Math.PI - 0.5, 1)] }))
    expect(isClosed(solid)).toBe(true)
    const on = (angle: number, radius: number) => topAt(solid, [radius * Math.cos(angle), -radius * Math.sin(angle)])
    const middle = Math.PI / 2
    for (const turn of [-0.24, 0, 0.24]) for (const radius of [1.5, 2.5]) expect(on(middle + turn, radius)).toBeCloseTo(1.5, 5)
    // The next step is one riser higher on one side, and one lower on the other.
    expect([on(middle - 0.26, 2), on(middle + 0.26, 2)].sort()).toEqual([1.3125, 1.6875].map((value) => expect.closeTo(value, 5)))
  })

  test('on a curve: what is under the landing stays under it', async () => {
    const { positions } = await solidOf(stair({ points: [[2, 0], [-2, 0]], bulges: { 0: 1 } }, { landings: [landing(Math.PI - 0.5, 1)] }))
    const radii = Array.from({ length: positions.length / 3 }, (_, i) => Math.hypot(positions[3 * i]!, positions[3 * i + 1]!))
    // 1.20 m wide around a radius of 2.00 m: between 1.40 m and 2.60 m, with straight parts at most 5 mm off the curve.
    expect(Math.min(...radii)).toBeGreaterThan(1.395)
    expect(Math.max(...radii)).toBeLessThan(2.605)
  })

  test('around a corner, longer than a square', async () => {
    // The corner is at 2.70 m. From 2.10 m to 4.10 m: 0.60 m before it and 1.40 m after it, then 7 goings of 0.30 m.
    const solid = await solidOf(stair(path([0, 0], [2.7, 0], [2.7, 3.5]), { landings: [landing(2.1, 2)] }))
    expect(topAt(solid, [2.05, 0.5])).toBeCloseTo(7 * 0.1875, 5)
    for (const place of [[2.15, 0.5], [3.25, -0.55], [2.15, -0.55], [2.7, 1.35]] as const) expect(topAt(solid, [...place])).toBeCloseTo(1.5, 5)
    expect(topAt(solid, [2.7, 1.45])).toBeCloseTo(9 * 0.1875, 5)
    expect(isClosed(solid)).toBe(true)
  })

  test('beside a corner whose steps turn', async () => {
    // Steps turn at 1.50 m, up to 0.60 m before and after. The landing is further, from 3.00 m to 4.00 m.
    const solid = await solidOf(stair(path([0, 0], [1.5, 0], [1.5, 5]), { landings: [landing(3, 1)] }))
    expect(isClosed(solid)).toBe(true)
    const flat = topAt(solid, [1.5, 2])!
    expect([topAt(solid, [1, 1.55]), topAt(solid, [2, 2.45])]).toEqual([expect.closeTo(flat, 5), expect.closeTo(flat, 5)])
  })

  test('with a landing at each corner: both are there', async () => {
    // Up along x = 0, back along x = 1.30 as in a U, with a landing of 0.90 m in the first flight too.
    const line = path([0, 0], [0, 4], [1.3, 4], [1.3, 0])
    const solid = await solidOf(stair(line, { corners: 'landing', landings: [landing(1.2, 0.9)] }))
    expect(isClosed(solid)).toBe(true)
    expect(topAt(solid, [0.5, 1.25])).toBeCloseTo(topAt(solid, [-0.5, 2.05])!, 5)
    expect(topAt(solid, [0, 4])).toBeCloseTo(topAt(solid, [1.3, 4])!, 5)
  })

  test('after a single riser: the landing goes down to the floor', async () => {
    // The corner is 0.60 m from the start, so its landing starts there. 10 risers of 0.30 m: one, and 9 on 8 goings of 0.30 m.
    const solid = await solidOf(stair(path([0, 0], [0.6, 0], [0.6, 3]), { corners: 'landing', risers: given(10) }))
    expect([topAt(solid, [0.6, 0]), topAt(solid, [0.6, 0.7])]).toEqual([0.3, 0.6].map((value) => expect.closeTo(value, 5)))
    // Under the landing, 1.20 m by 1.20 m, there is no gap between its 0.15 m and the floor.
    const below = topAt({ positions: solid.positions.map((value, i) => (i % 3 === 2 ? -value : value)), indices: solid.indices.toReversed() }, [0.1, -0.5])!
    expect(-below).toBeCloseTo(0, 5)
    expect(isClosed(solid)).toBe(true)
  })
})

describe('what does not fit is said', () => {
  const line = path([0, 0], [5.2, 0])

  test('a landing that goes past the arrival, or over another one', async () => {
    const reason = 'son palier de 1,00 m, à 4,50 m de son départ, dépasse son arrivée de 0,30 m.'
    expect(textOf(stair(line, { landings: [landing(4.5, 1)] }))).toContain(`L'escalier « Escalier » n'a pas la place de ses paliers : ${reason}`)
    expect((await shapesOf(stair(line, { landings: [landing(4.5, 1)] }))).get('s')!.incomplete).toEqual([`L'escalier « Escalier » n'a pas encore de volume : ${reason}`])
    expect(textOf(stair(line, { landings: [landing(2, 1), landing(2.5, 1)] }))).toContain(
      'son palier de 1,00 m, à 2,50 m de son départ, commence avant la fin du palier précédent.')
  })

  test('a landing that takes a part of a corner only', () => {
    expect(textOf(stair(path([0, 0], [2, 0], [2, 3]), { landings: [landing(1.8, 1)] }))).toContain(
      "son palier de 1,00 m, à 1,80 m de son départ, ne contient qu'une partie d'un angle.")
  })

  test('steps that cannot all have the same length', () => {
    // 2.00 m and 2.20 m, each for 8 risers: 2.00 / 7 = 0.286 m and 2.20 / 7 = 0.314 m.
    expect(textOf(stair(line, { landings: [landing(2, 1)] }))).toContain(
      "L'escalier « Escalier » n'a pas le même giron partout : 0,286 m et 0,314 m, à cause de la place de ses paliers.")
    expect(textOf(STRAIGHT)).not.toContain('giron')
  })

  test('a landing that is not known yet: nothing is invented', async () => {
    const waiting = stair(line, { landings: [{ at: given(2.1), length: unknown }] })
    expect((await shapesOf(waiting)).get('s')).toMatchObject({
      pieces: [], incomplete: ["L'escalier « Escalier » n'a pas encore de volume : il manque la longueur d'un palier."],
    })
    const plan = drawn(planDrawing(withSettings(project(waiting)), 'ground'))
    // Its place is known: 5.20 m by 1.20 m, and its line.
    expect(segmentsOf(plan, 'incomplete')).toHaveLength(5)
    expect(segmentsOf(plan, 'far-edge')).toEqual([])
  })
})

describe('on the drawings', () => {
  const isAcross = ([a, b]: readonly [Dot, Dot]) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(Math.abs(a[1] - b[1]) - 1.2) < 1e-6
  const placesOf = (lines: ReturnType<typeof segmentsOf>) => [...new Set(lines.filter(isAcross).map(([a]) => Number(a[0].toFixed(6))))].sort((a, b) => a - b)
  const house = withSettings(after(project(STRAIGHT), [add('sections', { id: 'a', name: 'AA', from: [-1, 0], to: [6, 0] })]))

  test('the plan shows the 16 risers, and nothing across the landing', () => {
    const plan = drawn(planDrawing(house, 'first'))
    const goings = [0, 3.1].flatMap((start) => Array.from({ length: 8 }, (_, i) => expect.closeTo(start + 0.3 * i, 5)))
    expect(placesOf(segmentsOf(plan, 'far-edge'))).toEqual(goings)
    // The edges stay 0.60 m from the line all along.
    const slanting = segmentsOf(plan, 'edge', 'far-edge').filter(([a, b]) => Math.abs(a[0] - b[0]) > 0.5 && Math.abs(a[1] - b[1]) > 1e-6)
    expect(slanting).toEqual([])
  })

  test('the plan of its own storey cuts it 1,20 m above the floor', () => {
    // 1.20 / 0.1875 = 6.4 risers, so 6.4 × 0.30 = 1.92 m, where the break line stands. The rest is dashed: the 8th riser, and the second flight.
    const plan = drawn(planDrawing(house, 'ground'))
    expect(segmentsOf(plan, 'edge').filter((ends) => ends.every(([x]) => Math.abs(x - 1.92) < 1e-6)).length).toBeGreaterThan(0)
    expect(placesOf(segmentsOf(plan, 'above'))).toEqual([2.1, ...Array.from({ length: 8 }, (_, i) => 3.1 + 0.3 * i)].map((x) => expect.closeTo(x, 5)))
  })

  test('the section cuts a landing 0,15 m thick', async () => {
    const shaper = await createShaper()
    shaper.update(house)
    const lines = segmentsOf(drawn(sectionDrawing(house, 'a', shaper.all())), 'cut')
    const at = (height: number) => lines.filter((ends) => ends.every(([, z]) => Math.abs(z - height) < 1e-4)).flat().map(([x]) => x)
    expect([Math.min(...at(1.5)), Math.max(...at(1.5))]).toEqual([expect.closeTo(2.1, 4), expect.closeTo(3.1, 4)])
    // The waist reaches the underside 0.21439 × 1.6 = 0.343 m after the last riser. The next one starts where its own goes below 1.35 m.
    expect(Math.min(...at(1.35))).toBeCloseTo(2.1 + 0.343, 3)
  })
})

describe('arriving on a half level', () => {
  /** The floor upstairs is at 3.00 m, and 1.40 m higher from x = 6. */
  const half = element('slab', 'half', { storey: 'first', outline: box(6, -2, 9, 2), holes: [], assembly: 'deck', top: at('above', 1.4) })
  const up = stair(path([0, 0], [6, 0]), { to: at('floor', 4.4), risers: given(24) })
  const risersOn = (...commands: Command[]) => segmentsOf(drawn(planDrawing(withSettings(project(...commands)), 'first')), 'far-edge').filter(([a, b]) => Math.abs(a[0] - b[0]) < 1e-6)

  test('a stair from the storey below is on the plan, with all its risers', () => {
    expect(new Set(risersOn(up, half).map(([a]) => a[0].toFixed(4))).size).toBe(24)
  })

  test('the plan depends on it, also when the floor is elsewhere and it passes the storey, and no longer when it ends under the floor', () => {
    const house = project(up, half, element('slab', 'floor', { storey: 'first', outline: box(0, 2, 9, 4), holes: [], assembly: 'deck', top: at('above') }))
    const plans = (commands: Command[]) => outputs(after(house, commands)).get('plan:first')
    expect(plans([set('s', ['risers'], given(25))])).not.toBe(plans([]))
    const elsewhere = set('half', ['top'], at('above', 1))
    expect(plans([elsewhere, set('s', ['risers'], given(25))])).not.toBe(plans([elsewhere]))
    const lower = [elsewhere, set('s', ['to'], at('floor', 2))]
    expect(plans([...lower, set('s', ['risers'], given(25))])).toBe(plans(lower))
  })

  test('a stair that starts on a half level above the cut is cut above its own start', () => {
    // From 1.50 m, cut 1.20 m higher. 8 risers for 1.50 m: 1.20 / 0.1875 = 6.4 risers, so 6.4 × 0.30 = 1.92 m.
    const plan = drawn(planDrawing(withSettings(project(stair(path([0, 0], [2.1, 0]), { from: at('floor', 1.5), risers: given(8) }))), 'ground'))
    const cut = segmentsOf(plan, 'edge').filter((ends) => ends.every(([x]) => Math.abs(x - 1.92) < 1e-5))
    expect(cut.length).toBeGreaterThan(0)
  })
})

test('a stair along a curve has the edge of a circle on the plan', () => {
  // 1.40 m and 2.60 m from the centre.
  const plan = drawn(planDrawing(withSettings(project(stair({ points: [[2, 0], [-2, 0]], bulges: { 0: 1 } }))), 'first'))
  const outside = segmentsOf(plan, 'edge').flat().filter(([x, y]) => Math.hypot(x, y) > 2.5)
  const middles = segmentsOf(plan, 'edge').map(([a, b]) => Math.hypot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)).filter((radius) => radius > 2.5)
  expect(Math.max(...outside.map(([x, y]) => Math.hypot(x, y)))).toBeCloseTo(2.6, 5)
  expect(Math.min(...middles)).toBeGreaterThan(2.59)
})
