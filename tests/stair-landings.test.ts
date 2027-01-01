import { describe, expect, test } from 'vitest'
import { outputs } from '../src/core'
import type { Command, Path, Point } from '../src/core'
import { planDrawing, sectionDrawing } from '../src/draw'
import { analyse } from '../src/project'
import { createShaper } from '../src/shapes'
import { createSolid } from '../src/view/solids'
import { createFloor } from '../src/view/walk'
import { add, after, done, given, refusal, set } from './core-sample'
import { drawn, segmentsOf, withSettings, type Dot } from './draw-reading'
import { at, box, element, extent, isClosed, path, project, shapesOf, topAt, volume } from './shapes-building'

/** 16 risers for 3.00 m, so 0.1875 m each, 1.20 m wide on a waist of 0.15 m. */
const stair = (line: Path, own: Record<string, unknown> = {}): Command => element('stair', 's', {
  name: 'Escalier', path: line, corners: 'landing', width: given(1.2), risers: given(16), from: at('floor'), to: at('above'), thickness: given(0.15), ...own,
})
/**
 * Up along x = 0, back along x = 1.30, with a well of 0.10 m. The corners are 2.56 m from both ends, so the landing starts
 * 2.56 − 0.60 = 1.96 m from them: 7 goings of 0.28 m for the 8 risers of each flight.
 */
const U = path([0, 0], [0, 2.56], [1.3, 2.56], [1.3, 0])
const solidOf = async (...commands: Command[]) => (await shapesOf(...commands)).get('s')!.pieces[0]!
const warningsOf = (...commands: Command[]) => analyse(project(...commands)).warnings.map(({ text }) => text)

describe('a stair in the shape of a U', () => {
  test('has two flights of equal steps and one landing halfway up', async () => {
    const solid = await solidOf(stair(U))
    for (let i = 0; i < 7; i++) {
      const [near, far] = [0.28 * i + 0.01, 0.28 * i + 0.27]
      for (const y of [near, far]) {
        expect(topAt(solid, [0.5, y])).toBeCloseTo((i + 1) * 0.1875, 5)
        expect(topAt(solid, [0.8, y])).toBeCloseTo((15 - i) * 0.1875, 5)
      }
    }
    // 8 × 0.1875 = 1.50 m, over the whole landing: from 1.96 m to 3.16 m, and from one side to the other.
    for (const place of [[-0.59, 1.97], [0.65, 1.97], [1.89, 1.97], [-0.59, 3.15], [1.89, 3.15], [0.65, 2.56]] as Point[]) expect(topAt(solid, place)).toBeCloseTo(1.5, 5)
    expect(topAt(solid, [0.65, 1.95])).toBeUndefined()
    // The last riser is the edge of the floor above.
    expect(extent(solid)).toEqual({ x: [-0.6, 1.9], y: [0, 3.16], z: [0, 2.8125] })
  })

  test('is one closed volume, whose waist goes on under the landing', async () => {
    const solid = await solidOf(stair(U))
    expect(isClosed(solid)).toBe(true)
    // Slope √(0.28² + 0.1875²) = 0.33698 m for 0.28 m: the waist of 0.15 m is 0.18053 m high.
    const waist = 0.18053
    const steps = (7 * 0.28 * 0.1875) / 2
    // First flight: less what would be under the floor. It meets the underside of the landing 0.1875 + 0.18053 − 0.15 = 0.21803 m higher.
    const first = steps + waist * 1.96 - (waist ** 2 * (0.28 / 0.1875)) / 2 + (0.21803 ** 2 * (0.28 / 0.1875)) / 2
    // Second flight: less what would be under the landing, 0.18053 − 0.15 = 0.03053 m high at its first riser.
    const second = steps + waist * 1.96 - (0.03053 ** 2 * (0.28 / 0.1875)) / 2
    // Landing: 2.50 × 1.20 m, 0.15 m thick.
    expect(volume(solid)).toBeCloseTo(1.2 * (first + second) + 2.5 * 1.2 * 0.15, 3)
  })

  test('with 17 risers: the steps stay equal and the landing takes what is left', async () => {
    // 9 risers up, 8 goings: 1.96 / 8 = 0.245 m. 8 risers after, 7 goings: 1.715 m, so the landing goes 0.245 m further.
    const solid = await solidOf(stair(U, { risers: given(17) }))
    const riser = 3 / 17
    expect(topAt(solid, [0, 0.245 * 7 + 0.12])).toBeCloseTo(8 * riser, 5)
    expect(topAt(solid, [0, 1.97])).toBeCloseTo(9 * riser, 5)
    expect(topAt(solid, [1.3, 1.73])).toBeCloseTo(9 * riser, 5)
    expect(topAt(solid, [1.3, 1.7])).toBeCloseTo(10 * riser, 5)
    expect(isClosed(solid)).toBe(true)
  })

  test('whose corners are closer than its width has one landing too', async () => {
    // The corners are 1.10 m apart, for a width of 1.20 m.
    const solid = await solidOf(stair(path([0, 0], [0, 2.56], [1.1, 2.56], [1.1, 0])))
    expect(topAt(solid, [0.55, 3.1])).toBeCloseTo(1.5, 5)
    expect(extent(solid)).toEqual({ x: [-0.6, 1.7], y: [0, 3.16], z: [0, 2.8125] })
    expect(isClosed(solid)).toBe(true)
  })

  test('is walked up, over the landing, to the floor above', async () => {
    const shapes = await shapesOf(stair(U), element('slab', 'floor', { outline: box(-1, -2, 3, 0), holes: [], assembly: 'deck', top: at('above') }))
    const solids = [...shapes.values()].map(createSolid)
    const floor = createFloor(() => solids)
    let place = floor.walk([0, -0.5, 0], 0, 3.06)
    expect(place).toEqual([0, 2.56, 1.5].map((value) => expect.closeTo(value, 3)))
    place = floor.walk(place, 1.3, 0)
    expect(place).toEqual([1.3, 2.56, 1.5].map((value) => expect.closeTo(value, 3)))
    place = floor.walk(place, 0, -3.56)
    expect(place).toEqual([1.3, -1, 3].map((value) => expect.closeTo(value, 3)))
  })
})

test('a turn with one landing on each side of a middle flight', async () => {
  // Between the landings: 2.88 − 1.20 = 1.68 m = 6 goings of 0.28 m. Before and after: 1.72 − 0.60 = 1.12 m = 4 goings. 5 + 7 + 5 = 17 risers.
  const solid = await solidOf(stair(path([0, 0], [0, 1.72], [2.88, 1.72], [2.88, 0]), { risers: given(17) }))
  const riser = 3 / 17
  expect(topAt(solid, [0, 1.72])).toBeCloseTo(5 * riser, 5)
  expect(topAt(solid, [0.6 + 0.28 * 5.5, 1.72])).toBeCloseTo(11 * riser, 5)
  expect(topAt(solid, [2.88, 1.72])).toBeCloseTo(12 * riser, 5)
  expect(topAt(solid, [2.88, 0.01])).toBeCloseTo(16 * riser, 5)
  expect(isClosed(solid)).toBe(true)
})

test('without a corner, a landing changes nothing', async () => {
  const line = path([0, 0], [4.2, 0])
  expect((await solidOf(stair(line))).positions).toEqual((await solidOf(stair(line, { corners: 'steps' }))).positions)
})

describe('what does not fit is said', () => {
  test('a corner too near the start of the stair', async () => {
    const line = path([0, 0], [0, 0.4], [3, 0.4])
    // Half of the width: 0.60 m.
    const reason = "il n'y a que 0,40 m entre son départ et son premier angle, et le palier en demande 0,60 m."
    expect(warningsOf(stair(line))).toContain(`L'escalier « Escalier » n'a pas la place de ses paliers : ${reason}`)
    expect((await shapesOf(stair(line))).get('s')!.incomplete).toEqual([`L'escalier « Escalier » n'a pas encore de volume : ${reason}`])
  })

  test('two corners with less than a step between them, when the stair does not come back', () => {
    // In the shape of a Z, the corners are 1.40 m apart: 1.40 − 1.20 = 0.20 m between two landings, less than a going of 1.96 / 7 = 0.28 m.
    const line = path([0, 0], [0, 2.56], [1.4, 2.56], [1.4, 5.12])
    expect(warningsOf(stair(line))).toContain(
      "L'escalier « Escalier » n'a pas la place d'une marche entre deux angles : il y reste 0,20 m, pour un giron de 0,28 m. Un seul palier les réunit.")
    expect(warningsOf(stair(U)).join()).not.toContain('palier')
  })

  test('fewer risers than its flights need', () => {
    expect(warningsOf(stair(U, { risers: given(2) }))).toContain(
      "L'escalier « Escalier » n'a pas la place de ses paliers : il faut au moins 3 contremarches pour ses 2 volées.")
  })
})

test('the core accepts only steps or landings', () => {
  const house = project(stair(U))
  expect(refusal(house, [set('s', ['corners'], 'steps')])).toBe('accepted')
  expect(refusal(house, [set('s', ['corners'], 'round')])).toContain('Angles')
})

test('changing steps for landings concerns the stair and the drawings that show it', () => {
  const house = after(project(stair(U, { corners: 'steps' })), [
    add('elevations', { id: 'south', name: 'Façade sud', towards: 90 }),
    add('sections', { id: 'a', name: 'AA', from: [0, -1], to: [0, 4] }),
    add('sections', { id: 'far', name: 'BB', from: [9, 4], to: [9, -1] }),
  ])
  expect(done(house, [set('s', ['corners'], 'landing')]).changed.sort()).toEqual(['elevation:south', 'plan:first', 'plan:ground', 'section:a', 'solid:s'])
  // Steps are what a stair has when nothing is said.
  expect([...outputs(after(house, [set('s', ['corners'], null)]))]).toEqual([...outputs(house)])
})

describe('on the drawings', () => {
  const house = withSettings(after(project(stair(U)), [add('sections', { id: 'a', name: 'AA', from: [0, 4], to: [0, -1] })]))
  const isFlat = ([a, b]: readonly [Dot, Dot]) => Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(Math.abs(a[0] - b[0]) - 1.2) < 1e-6

  /** Where the lines across one of the two flights are. */
  const placesOf = (lines: ReturnType<typeof segmentsOf>, flight: 'left' | 'right') => [...new Set(
    lines.filter(([a, b]) => (a[0] + b[0]) / 2 < 0.65 === (flight === 'left')).map(([a]) => Number(a[1].toFixed(6))),
  )].sort((a, b) => a - b)

  test('the plan of the floor above shows 16 risers, and none on the landing', () => {
    const risers = segmentsOf(drawn(planDrawing(house, 'first')), 'far-edge').filter(isFlat)
    const goings = Array.from({ length: 8 }, (_, i) => expect.closeTo(0.28 * i, 5))
    expect([placesOf(risers, 'left'), placesOf(risers, 'right')]).toEqual([goings, goings])
  })

  test('the plan cuts the stair 1,20 m above its floor', () => {
    // 1.20 / 0.1875 = 6.4 risers, so 6.4 × 0.28 = 1.792 m from the start, where the break line stands. The rest is dashed.
    const plan = drawn(planDrawing(house, 'ground'))
    const cut = segmentsOf(plan, 'edge').filter(([a, b]) => Math.abs(a[1] - 1.792) < 1e-5 && Math.abs(b[1] - 1.792) < 1e-5)
    expect(cut.length).toBeGreaterThan(0)
    const dashed = segmentsOf(plan, 'above').filter(isFlat)
    expect(placesOf(dashed, 'left')).toEqual([expect.closeTo(1.96, 5)])
    expect(placesOf(dashed, 'right')).toHaveLength(8)
  })

  test('the section along the first flight cuts the landing, 0,15 m thick', async () => {
    const shaper = await createShaper()
    shaper.update(house)
    const lines = segmentsOf(drawn(sectionDrawing(house, 'a', shaper.all())), 'cut')
    // The section runs against y, from the outside of the landing at −3.16 m to its last riser at −1.96 m.
    const at = (height: number) => lines.filter((ends) => ends.every(([, z]) => Math.abs(z - height) < 1e-4)).flat().map(([x]) => x)
    expect([Math.min(...at(1.5)), Math.max(...at(1.5))]).toEqual([expect.closeTo(-3.16, 4), expect.closeTo(-1.96, 4)])
    // The waist reaches the underside 0.21803 × 0.28 / 0.1875 = 0.3256 m after the last riser.
    expect([Math.min(...at(1.35)), Math.max(...at(1.35))]).toEqual([expect.closeTo(-3.16, 4), expect.closeTo(-1.96 - 0.3256, 3)])
  })
})
