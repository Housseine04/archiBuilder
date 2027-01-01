import { describe, expect, test } from 'vitest'
import { makeModel } from '../src/around/model'
import { hiding } from '../src/around/model/hiding'
import { groundUnder } from '../src/around/model/under'
import type { AroundModel, Extract, Mesh, ModelOrder } from '../src/around/types'
import { around, box, given, neighbour, town, unknown } from './around-town'

const order = (own: Partial<ModelOrder> = {}): ModelOrder => ({ around: around(), north: 90, footprint: [], hasBasement: false, ...own })
const made = (extract: Extract, own: Partial<ModelOrder> = {}): AroundModel => makeModel(extract, order(own))!

/** The highest surface over a place, as one would measure it from above. */
function heightAt({ positions, triangles }: Mesh, x: number, y: number): number | null {
  let highest: number | null = null
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((n) => [0, 1, 2].map((k) => positions[triangles[i + n]! * 3 + k]!)) as [number[], number[], number[]]
    const size = (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!)
    if (Math.abs(size) < 1e-9) continue
    const v = ((x - a[0]!) * (c[1]! - a[1]!) - (y - a[1]!) * (c[0]! - a[0]!)) / size
    const w = ((b[0]! - a[0]!) * (y - a[1]!) - (b[1]! - a[1]!) * (x - a[0]!)) / size
    if (v < -1e-6 || w < -1e-6 || v + w > 1 + 1e-6) continue
    const z = a[2]! + v * (b[2]! - a[2]!) + w * (c[2]! - a[2]!)
    highest = Math.max(highest ?? -Infinity, z)
  }
  return highest
}

describe('the ground', () => {
  test('nothing is shown while the height of level 0,00 is unknown', () => {
    expect(makeModel(town(), order({ around: around({ zero: unknown }) }))).toBeNull()
  })

  test('the slope is counted from level 0,00', () => {
    // The ground is at 30 m in the middle and rises by 1 m every 20 m. Level 0,00 is at 29,50 m.
    const model = made(town(), { around: around({ zero: given(29.5) }) })
    expect(heightAt(model.relief, 40, 100)).toBeCloseTo(0.5 + 5, 2)
    expect(groundUnder(model, 40, 100)).toBeCloseTo(5.5, 2)
  })

  test('the ground turns and moves with the building', () => {
    // North is along +x. The origin is 60 m north of the middle, where the ground is at 33 m.
    const model = made(town(), { around: around({ at: [0, 60] }), north: 0 })
    expect(heightAt(model.relief, 0, 0)).toBeCloseTo(3, 2)
    expect(heightAt(model.relief, 20, 0)).toBeCloseTo(4, 2)
    expect(groundUnder(model, 20, 0)).toBeCloseTo(4, 2)
  })

  test('the hill does not go through the building', () => {
    // At the back of a house of 10 × 12 m the ground is 0,60 m above the floor: it stops at the wall.
    const footprint = [{ outer: box(-5, 0, 10, 12), holes: [] }]
    const model = made(town(), { footprint })
    expect(heightAt(model.relief, 0, 6)).toBeCloseTo(-0.03, 3)
    expect(heightAt(model.relief, 0, 12.5)).toBeCloseTo(0.625, 1)
    expect(heightAt(model.relief, 7, 6)).toBeCloseTo(0.3, 1)
    // With a basement, nothing closes the hole.
    expect(heightAt(made(town(), { footprint, hasBasement: true }).relief, 0, 6)).toBeNull()
  })
})

describe('neighbours', () => {
  const rules = around({ heights: { storey: given(3), building: unknown, tree: unknown } })
  const extract = town({
    neighbours: [
      neighbour('known', box(20, -5, 10, 10), { height: 12 }),
      neighbour('counted', box(40, -5, 10, 10), { storeys: 3 }),
      neighbour('bare', box(60, -5, 10, 10)),
    ],
  })

  test('each one stands on its ground at its height, and an unknown height shows only an outline', () => {
    const model = made(extract, { around: rules })
    // The ground is at 0 in the middle of the blocks. 3 × 3 = 9 m.
    expect(heightAt(model.volumes, 25, 0)).toBeCloseTo(12, 2)
    expect(heightAt(model.volumes, 45, 0)).toBeCloseTo(9, 2)
    expect(heightAt(model.volumes, 65, 0)).toBeNull()
    expect(model.counts).toEqual({ measured: 1, architect: 0, storeys: 1, rule: 0, unknown: 1 })
    const ends = [...model.edges.owners].flatMap((owner, i) => (owner === 2 ? [model.edges.ends.slice(i * 6, i * 6 + 3)] : []))
    expect(ends.length).toBeGreaterThan(3)
    for (const [x, , z] of ends) {
      expect(x).toBeGreaterThanOrEqual(60)
      expect(Math.abs(z!)).toBeLessThan(0.4)
    }
  })

  test('an estimated height is marked, a measured one is not', () => {
    const { standing, volumes } = made(extract, { around: rules })
    const marks = new Map<number, number>()
    for (const owner of volumes.owners) marks.set(owner, standing[owner * 8 + 5]!)
    expect([...marks]).toEqual([[0, 0], [1, 1]])
  })

  test('a hidden neighbour is gone, and a corrected one has the height of the architect', () => {
    const model = made(extract, { around: { ...rules, corrections: { known: { height: 7.5 }, counted: { hidden: true } } } })
    expect(heightAt(model.volumes, 25, 0)).toBeCloseTo(7.5, 2)
    expect(heightAt(model.volumes, 45, 0)).toBeNull()
    expect(model.counts).toMatchObject({ architect: 1, storeys: 0 })
  })

  test('the croquis get those near the building, with the top counted from level 0,00', () => {
    // Level 0,00 is 1 m above the ground in the middle: a house of 12 m on that ground ends 11 m above it, and three storeys of 3 m end at 8 m.
    const { beside } = made(extract, { around: { ...rules, zero: given(31) }, footprint: [{ outer: box(-10, -5, 8, 10), holes: [] }] })
    // The building ends at x = −2: the third one, at x = 60, is 62 m away, and out of the picture.
    expect(beside).toEqual([
      { footprint: [{ outer: box(20, -5, 10, 10), holes: [] }], height: expect.closeTo(11, 2) },
      { footprint: [{ outer: box(40, -5, 10, 10), holes: [] }], height: expect.closeTo(8, 2) },
    ])
    // Nearer, it is there with its outline, and nobody invents its height.
    expect(made(extract, { around: rules, footprint: [{ outer: box(0, -5, 8, 10), holes: [] }] }).beside[2]!.height).toBeNull()
  })

  test('the real roof is kept, and its correction keeps its shape', () => {
    // A house of 10 × 8 m at 30 m above the sea: eaves at 6 m, ridge at 9 m.
    const points = new Float64Array([0, 0, 30, 10, 0, 30, 10, 8, 30, 0, 8, 30, 0, 0, 36, 10, 0, 36, 10, 8, 36, 0, 8, 36, 0, 4, 39, 10, 4, 39])
    const faces = [[0, 1, 5, 4], [1, 2, 6, 9, 5], [2, 3, 7, 6], [3, 0, 4, 8, 7], [4, 5, 9, 8], [6, 7, 8, 9]]
    const house = town({ neighbours: [neighbour('a', box(0, 0, 10, 8), { height: 9, volume: { points, faces } })] })
    const roof = made(house).volumes
    expect(heightAt(roof, 5, 4)).toBeCloseTo(9, 2)
    // Halfway between eaves and ridge: 6 + 3 / 2.
    expect(heightAt(roof, 5, 2)).toBeCloseTo(7.5, 2)
    const lower = made(house, { around: around({ corrections: { a: { height: 6 } } }) }).volumes
    expect(heightAt(lower, 5, 2)).toBeCloseTo((7.5 * 6) / 9, 2)
  })

  test('a passage stays open under a building', () => {
    const model = made(town({ neighbours: [neighbour('a', box(0, -5, 10, 10), { height: 12, under: { height: 4 } })] }))
    const heights = [...model.volumes.positions].filter((_, i) => i % 3 === 2)
    expect(Math.min(...heights)).toBeCloseTo(4, 2)
  })
})

describe('trees', () => {
  const extract = town({ trees: [{ id: 'a', at: [10, 0], height: 12 }, { id: 'b', at: [20, 0], height: null }] })

  test('one with a height is a ball on a pin that reaches it, one without is a ring on the ground', () => {
    const { crowns, counts } = made(extract)
    expect(crowns.owners).toHaveLength(1)
    const [x, , z, radius] = crowns.balls
    expect(x).toBeCloseTo(10)
    expect(z! + radius!).toBeCloseTo(12, 4)
    expect(counts.unknown).toBe(0)
    expect(made(extract, { around: around({ heights: { storey: unknown, building: unknown, tree: given(8) } }) }).crowns.owners).toHaveLength(2)
  })
})

describe('the picture of the ground', () => {
  const at = ({ ground: { distances, size, place: [a, b, c, d, e, f] } }: AroundModel, x: number, y: number, channel: number) =>
    distances[(Math.floor((d * x + e * y + f) * size) * size + Math.floor((a * x + b * y + c) * size)) * 4 + channel]! > 128
  const [STREET, PAVEMENT, GREEN, WATER] = [0, 1, 2, 3]

  test('streets, lawns and ponds lie where the map has them, turned with the building', () => {
    const model = made(town({
      grounds: [
        { kind: 'green', area: { outer: box(-40, 20, 60, 40), holes: [box(-10, 30, 10, 10).reverse()] } },
        { kind: 'water', area: { outer: box(-10, 30, 10, 10), holes: [] } },
        { kind: 'street', area: { outer: box(-100, -6, 200, 6), holes: [] } },
        // Two areas that touch are one: there is no kerb between them.
        { kind: 'street', area: { outer: box(-100, -12, 200, 6), holes: [] } },
      ],
    }), { north: 0 })
    // North is along +x: what is 30 m to the north and 5 m to the west is at x = 30, y = 5.
    expect(at(model, 35, 5, WATER)).toBe(true)
    expect(at(model, 35, 5, GREEN)).toBe(false)
    expect(at(model, 50, 5, GREEN)).toBe(true)
    expect(at(model, -3, 0, STREET)).toBe(true)
    expect(at(model, -6, 0, STREET)).toBe(true)
    expect(at(model, 2, 0, STREET)).toBe(false)
    expect(at(model, 2, 0, PAVEMENT)).toBe(false)
  })
})

describe('what hides the building', () => {
  // Flat ground, a building 10 m high and 20 m long in the middle, seen from the south.
  const flat = { ...town().relief, heights: town().relief.heights.map(() => 30) }
  const names = ['before', 'low', 'beside', 'behind', 'long', 'tree']
  const hidden = (eye: [number, number, number]) => {
    const model = made(town({
      relief: flat,
      neighbours: [
        neighbour('before', box(-4, -40, 8, 8), { height: 12 }),
        neighbour('low', box(-4, -30, 8, 4), { height: 2.5 }),
        neighbour('beside', box(15, -5, 10, 10), { height: 12 }),
        neighbour('behind', box(-5, 20, 10, 10), { height: 30 }),
        // Its middle is far to the side, but its end stands in the way.
        neighbour('long', box(3, -60, 120, 8), { height: 15 }),
      ],
      trees: [{ id: 'tree', at: [-2, -20], height: 9 }],
    }))
    return [...hiding(model)(eye, { centre: [0, 0, 5], reach: 12 })].map((owner) => names[owner])
  }

  test('from the street, everything before it gives way, and nothing beside or behind it', () => {
    expect(hidden([0, -90, 1.6])).toEqual(['before', 'low', 'long', 'tree'])
  })

  test('from above, what the eye passes over stays', () => {
    // From 80 m up at 90 m, the line of sight to the foot of the building passes 28 m above the nearest house.
    expect(hidden([0, -90, 80])).toEqual([])
  })

  test('from the other side, the one behind becomes the one before', () => {
    expect(hidden([0, 90, 1.6])).toEqual(['behind'])
  })
})
