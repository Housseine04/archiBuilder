import { describe, expect, test } from 'vitest'
import { footprintOf, orderOf } from '../src/around/building'
import { removeSurroundings } from '../src/around/commands'
import { makeModel } from '../src/around/model'
import { groundUnder } from '../src/around/model/under'
import { reliefFor } from '../src/around/relief'
import type { Mesh } from '../src/around/types'
import { createLandscaper, heightOfLand } from '../src/ground'
import { area } from '../src/plan'
import type { Command, Project } from '../src/project'
import { around, box, given, town, unknown } from './around-town'
import { add, after } from './core-sample'
import { halfLevels, hipped } from './croquis-homes'

const choose = (field: string, to: unknown): Command => ({ do: 'settings', field: [field], to }) as Command
const levelled = (height: number) => ({ id: 'p', kind: 'flat', outline: { points: box(-14, -10, 40, 30) }, height: { above: 'zero', value: given(height) } })
/** A plot of 40 by 30 m, flat at +1,00, whose south side is the street. The house of the orchard stands on it. */
const plot = (own: object = {}) => ({
  outline: { points: box(-14, -10, 40, 30) }, digs: [],
  marks: [levelled(1)], ...own,
})
/** North is up the sheet, level 0,00 is at 30 m, and the maps rise by 1 m every 20 m to the north. */
const placed = (...more: Command[]): Project => hipped(choose('north', given(90)), choose('around', around()), choose('ground', plot()), ...more)
const landOf = async (project: Project, relief = reliefFor(town(), project)) => (await createLandscaper())(project, undefined, relief) ?? null

/** Every height at which a vertical line meets a mesh. */
function heightsAt({ positions, triangles }: Mesh, x: number, y: number): number[] {
  const found: number[] = []
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((n) => [0, 1, 2].map((k) => positions[triangles[i + n]! * 3 + k]!)) as [number[], number[], number[]]
    const size = (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!)
    if (Math.abs(size) < 1e-6) continue
    const v = ((x - a[0]!) * (c[1]! - a[1]!) - (y - a[1]!) * (c[0]! - a[0]!)) / size
    const w = ((b[0]! - a[0]!) * (y - a[1]!) - (b[1]! - a[1]!) * (x - a[0]!)) / size
    if (v >= 0 && w >= 0 && v + w <= 1) found.push(a[2]! + v * (b[2]! - a[2]!) + w * (c[2]! - a[2]!))
  }
  return found
}

describe('the relief of the maps in the project', () => {
  test('has the axes of the project, and its heights above the sea', () => {
    // North is along +x, and the origin lies 60 m north of the middle of the maps, at 33 m. One metre along x is one metre further north.
    const project = placed(choose('north', given(0)), choose('around', around({ at: [0, 60] })))
    const { points, step } = reliefFor(town(), project)!
    expect(step).toBe(5)
    for (const [x, , altitude] of points) expect(altitude).toBeCloseTo(33 + x / 20, 6)
    // Around the plot of 40 by 30 m and no further: a crossing every 5 m, with one more row on each side.
    expect(points.length).toBeGreaterThanOrEqual(9 * 7)
    expect(points.length).toBeLessThan(12 * 10)
  })

  test('is the same one until the place changes', () => {
    const [extract, project] = [town(), placed()]
    const first = reliefFor(extract, project)
    expect(reliefFor(extract, after(project, [choose('areaRule', 'structure-faces')]))).toBe(first)
    expect(reliefFor(extract, after(project, [choose('around', around({ at: [1, 0] }))]))).not.toBe(first)
  })

  test('waits for the north, and for its own maps', () => {
    expect(reliefFor(town(), placed(choose('north', unknown)))).toBeUndefined()
    expect(reliefFor(town({ id: 'other' }), placed())).toBeUndefined()
  })

  test('makes the land where the architect gave no height', async () => {
    const land = (await landOf(placed(choose('ground', plot({ marks: [] })))))!
    // 30 m + 15 / 20 above the sea, and level 0,00 is at 30 m.
    expect(heightOfLand(land, [20, 15])).toBeCloseTo(0.75, 2)
    expect(heightOfLand(land, [-10, -8])).toBeCloseTo(-0.4, 2)
  })
})

describe('one ground around the building', () => {
  test('the land of the architect counts on her plot, the maps outside', async () => {
    const project = placed()
    const land = await landOf(project)
    const extract = town({ trees: [{ id: 'mine', at: [20, 10], height: 8 }, { id: 'theirs', at: [20, 40], height: 8 }] })
    const model = makeModel(extract, orderOf(project, land)!)!
    expect(heightsAt(model.relief, 20, 10)).toEqual([])
    expect(groundUnder(model, 20, 10)).toBeCloseTo(1, 6)
    // 42 m to the north, the maps give 42 / 20 = 2.10 m.
    expect(heightsAt(model.relief, 21, 42)).toEqual([expect.closeTo(2.1, 2)])
    expect(groundUnder(model, 21, 42)).toBeCloseTo(2.1, 2)
    // Each tree stands on its own ground: 1 + 8, and 2 + 8.
    const tops = [0, 1].map((i) => model.crowns.balls[i * 4 + 2]! + model.crowns.balls[i * 4 + 3]!)
    expect(tops).toEqual([expect.closeTo(9, 2), expect.closeTo(10, 2)])
  })

  test('the maps go down to a land that is lower than they are', async () => {
    // At the north side of the plot, at y = 20, the maps are at +1,00. The plot is at 0,20.
    const project = placed(choose('ground', plot({ marks: [levelled(0.2)] })))
    const { positions, normals } = makeModel(town(), orderOf(project, await landOf(project))!)!.relief
    const side = [...Array(positions.length / 3).keys()].filter((i) => Math.abs(positions[i * 3 + 1]! - 19.98) < 1e-3 && positions[i * 3]! > -13 && positions[i * 3]! < 25)
    const heights = side.map((i) => positions[i * 3 + 2]!)
    expect(Math.max(...heights)).toBeCloseTo(1, 2)
    expect(Math.min(...heights)).toBeLessThan(0.2)
    // It is seen from the plot, which lies to the south of it.
    for (const i of side) expect(normals[i * 4 + 1]).toBe(-32767)
  })

  test('without a land of her own, the building is taken out of the maps as before', async () => {
    const project = placed(choose('ground', undefined))
    const order = orderOf(project, await landOf(project))!
    expect(order).not.toHaveProperty('land')
    const model = makeModel(town(), order)!
    expect(heightsAt(model.relief, 5, 4)).toEqual([])
    expect(heightsAt(model.relief, 21, 12)).toEqual([expect.closeTo(0.6, 2)])
  })

  test('the ground between the house and the next crossings of the maps keeps its height', () => {
    // A hill of one crossing, 2 m high, 5 m from the house: it stands right beside the cut.
    const extract = town()
    const { reach, step, across } = extract.relief
    extract.relief.heights[((10 + reach) / step) * across + (-5 + reach) / step]! += 2
    const model = makeModel(extract, { around: around(), north: 90, footprint: [{ outer: box(0, 0, 10, 8), holes: [] }], hasBasement: false })!
    expect(heightsAt(model.relief, -5.001, 9.999)[0]).toBeCloseTo(0.5 + 2, 1)
  })
})

describe('the height of level 0,00', () => {
  const zeroIn = (project: Project) => orderOf(project, null)!.around.zero

  test('has one answer, wherever it was given', () => {
    const waiting = choose('around', around({ zero: unknown }))
    expect(zeroIn(placed(waiting, choose('ground', plot({ zero: given(31.4) }))))).toEqual(given(31.4))
    expect(zeroIn(placed(choose('ground', plot({ zero: given(31.4) }))))).toEqual(given(30))
    expect(orderOf(placed(choose('north', unknown)), null)).toBeNull()
  })

  test('stays with the land when the surroundings go', () => {
    const project = placed()
    const left = after(project, removeSurroundings(project.settings))
    expect(left.settings).not.toHaveProperty('around')
    expect(left.settings.ground!.zero).toEqual(given(30))
    expect(after(hipped(choose('around', around()), choose('ground', undefined)), removeSurroundings()).settings).not.toHaveProperty('ground')
  })
})

describe('what the building covers', () => {
  const covered = (project: Project) => footprintOf(project).reduce((sum, one) => sum + area(one), 0)

  test('both halves of a split level', () => {
    // From −0.30 to 12.30, and from −0.30 to 8.30.
    expect(covered(halfLevels())).toBeCloseTo(12.6 * 8.6, 1)
  })

  test('a wall that comes up from the cellar', () => {
    const wing = { id: 'wing', type: 'wall', storey: 'cellar', path: { points: [[14, 0], [18, 0]] }, assembly: 'wall', line: 'left', external: true, base: { level: 'low', offset: given(0) }, top: { level: 'high', offset: given(0) } }
    // Four metres of a wall of 0.30 m beside the house.
    expect(covered(hipped(add('elements', wing))) - covered(hipped())).toBeCloseTo(4 * 0.3, 2)
  })
})
