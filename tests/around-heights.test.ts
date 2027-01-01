import { describe, expect, test } from 'vitest'
import { beneath, footprintOf, middleOf } from '../src/around/building'
import { creditLine, creditsOf } from '../src/around/credits'
import { correct, giveHeight, giveZero, hide, placeAt, removeSurroundings, restore, standAt } from '../src/around/commands'
import { EXTRACT_TYPE } from '../src/around/constants'
import { readExtract, writeExtract } from '../src/around/file'
import { openHeights, standingOf, treeStanding } from '../src/around/heights'
import { apply, createSession } from '../src/core'
import type { Author, Command, Point } from '../src/core'
import { sampleVilla } from '../src/samples/villa'
import { around, box, given, neighbour, town, unknown } from './around-town'

describe('the height of a neighbour', () => {
  const [measured, counted, bare] = [neighbour('a', box(0, 0, 10, 10), { height: 12.4, storeys: 4 }), neighbour('b', box(0, 0, 10, 10), { storeys: 3 }), neighbour('c', box(0, 0, 10, 10))]

  test('the map comes first, then the storeys, then the rule of the project', () => {
    const rules = around({ heights: { storey: given(2.9), building: given(8), tree: unknown } })
    expect(standingOf(measured, rules)).toMatchObject({ from: 'measured', top: 12.4 })
    // 3 × 2,90 = 8,70 m.
    expect(standingOf(counted, rules)).toMatchObject({ from: 'storeys', top: 8.7 })
    expect(standingOf(bare, rules)).toMatchObject({ from: 'rule', top: 8 })
  })

  test('without an answer of the architect, nothing is invented', () => {
    expect(standingOf(counted, around())).toMatchObject({ from: 'unknown', top: 0 })
    expect(standingOf(bare, around())).toMatchObject({ from: 'unknown' })
    expect(treeStanding({ id: 't', at: [0, 0], height: null }, around()).from).toBe('unknown')
  })

  test('a correction wins over the map', () => {
    expect(standingOf(measured, around({ corrections: { a: { height: 15 } } }))).toMatchObject({ from: 'architect', top: 15 })
  })

  test('a volume over a passage keeps the passage open', () => {
    const bridge = neighbour('d', box(0, 0, 10, 4), { height: 12, under: { height: 4 } })
    expect(standingOf(bridge, around())).toMatchObject({ bottom: 4, top: 12 })
    const arch = neighbour('e', box(0, 0, 10, 4), { storeys: 4, under: { storeys: 1 } })
    expect(standingOf(arch, around({ heights: { storey: given(3), building: unknown, tree: unknown } }))).toMatchObject({ bottom: 3, top: 12 })
  })

  test('the architect is asked only what is missing, with how many neighbours wait', () => {
    const extract = town({ neighbours: [measured, counted, bare, neighbour('f', box(20, 0, 5, 5))], trees: [{ id: 't', at: [0, 30], height: 9 }] })
    expect(openHeights(extract, around()).map(({ field, count }) => [field, count])).toEqual([['storey', 1], ['building', 2]])
    // A hidden neighbour asks nothing, and an answer stays visible so that it can be changed.
    const after = around({ corrections: { f: { hidden: true } }, heights: { storey: given(3), building: unknown, tree: unknown } })
    expect(openHeights(extract, after)).toEqual([{ field: 'storey', count: 1, value: given(3) }, { field: 'building', count: 1, value: unknown }])
  })
})

describe('the file of an extract', () => {
  test('gives back what was written, to the centimetre', async () => {
    const roof = { points: new Float64Array([0, 0, 30, 10, 0, 30, 10, 8, 30, 0, 8, 30, 0, 4, 39.126, 10, 4, 39.126]), faces: [[0, 1, 5, 4], [1, 2, 5], [2, 3, 4, 5], [3, 0, 4]] }
    const extract = town({
      neighbours: [neighbour('a', box(0, 0, 10, 8), { height: 9.126, volume: roof }), neighbour('b', box(-20.004, 3, 7.5, 9), { storeys: 2, under: { storeys: 1 } })],
      trees: [{ id: 't', at: [12.345, -6.789], height: null }],
      grounds: [{ kind: 'water', area: { outer: box(-50, -50, 30, 10), holes: [box(-40, -48, 5, 5).reverse()] } }],
    })
    const file = await writeExtract(extract)
    expect(file.type).toBe(EXTRACT_TYPE)
    const read = await readExtract(file)
    expect(read.neighbours[0]).toMatchObject({ id: 'a', height: 9.13, volume: { faces: roof.faces } })
    expect(read.neighbours[0]!.volume!.points[14]).toBe(39.13)
    expect(read.neighbours[1]).toMatchObject({ id: 'b', storeys: 2, under: { storeys: 1 }, footprint: [{ outer: [[-20, 3], [-12.5, 3], [-12.5, 12], [-20, 12]], holes: [] }] })
    expect(read.trees).toEqual([{ id: 't', at: [12.35, -6.79], height: null }])
    expect(read.grounds).toEqual(extract.grounds)
    expect(read.sources).toEqual(extract.sources)
    expect(read.relief.heights[0]).toBe(13.5)
  })

  test('a damaged file says what to do', async () => {
    await expect(readExtract(new Blob(['something else']))).rejects.toThrow("Le fichier des alentours n'est pas lisible.")
  })
})

describe('the building in its place', () => {
  const villa = sampleVilla()
  const after = (commands: Command[], author: Author = 'architect') => {
    const result = apply(villa, commands, author)
    return result.ok ? result.project : result.reason
  }
  const footprint = footprintOf(villa)
  const middle = middleOf(footprint)

  test('its middle goes on the chosen place, whatever the north', () => {
    for (const north of [undefined, 82, 200]) {
      const project = after(placeAt(town(), null, middle, north))
      if (typeof project === 'string') throw new Error(project)
      const turn = ((90 - (north ?? 90)) * Math.PI) / 180
      const { at } = project.settings.around!
      expect(at[0] + middle[0] * Math.cos(turn) - middle[1] * Math.sin(turn)).toBeCloseTo(0, 9)
      expect(at[1] + middle[0] * Math.sin(turn) + middle[1] * Math.cos(turn)).toBeCloseTo(0, 9)
      expect(project.settings.location).toEqual({ latitude: 50.85, longitude: 4.35 })
      // Nobody gave the ground yet.
      expect(project.settings.around!.zero).toEqual({ status: 'unknown' })
    }
  })

  test('the maps collected again at the same place keep what the architect did', () => {
    const before = around({ at: [3, 4], zero: given(21), corrections: { a: { hidden: true } }, heights: { storey: given(3), building: unknown, tree: unknown } })
    const [first] = placeAt(town({ id: 'new', neighbours: [neighbour('a', box(0, 0, 10, 10))] }), null, [0, 0], 90, { around: before, centre: town().centre })
    expect(first).toMatchObject({ to: { extract: 'new', at: [3, 4], zero: given(21), corrections: before.corrections } })
    const elsewhere = placeAt(town({ id: 'far', centre: { latitude: 50.9, longitude: 4.35 } }), null, [0, 0], 90, { around: before, centre: town().centre })
    expect(elsewhere[0]).toMatchObject({ to: { zero: { status: 'unknown' }, corrections: {}, heights: before.heights } })
  })

  test('each gesture is one step to undo, and removing the surroundings leaves nothing', () => {
    const session = createSession(villa)
    for (const commands of [placeAt(town(), null, middle, 82), standAt([5, -3], 442), giveZero(21.5), giveHeight('storey', 3), hide(around(), ['a', 'b']), correct(around(), 'c', 7), restore(['a'])]) expect(session.run(commands, { author: 'architect', label: 'Alentours' }).ok).toBe(true)
    const { around: now, north } = session.project.settings
    // 442° is one whole turn and 82°.
    expect(north).toEqual(given(82))
    expect(now).toMatchObject({ at: [5, -3], zero: given(21.5), corrections: { b: { hidden: true }, c: { height: 7 } } })
    expect(now!.corrections).not.toHaveProperty('a')
    session.undo()
    expect(session.project.settings.around!.corrections).toHaveProperty('a')
    session.run(removeSurroundings(), { author: 'architect', label: 'Alentours retirés' })
    expect(session.project.settings).not.toHaveProperty('around')
  })

  test('Claude cannot choose the place', () => {
    expect(after(placeAt(town(), null, middle, 82), 'claude')).toBe("Seul l'architecte peut changer ce réglage.")
  })

  test('what stands where the building goes is proposed, the most covered first', () => {
    const [x, y] = middle
    const extract = town({
      neighbours: [
        neighbour('far', box(x + 60, y, 10, 10)),
        // 2 × 2 m under the building, of 4 × 50: 2 % is a matter of precision.
        neighbour('beside', box(x + 5, y - 52, 4, 50 - 0.2)),
        neighbour('half', box(x - 2, y - 2, 4, 40)),
        neighbour('under', box(x - 2, y - 2, 4, 4)),
      ],
      trees: [{ id: 'tree', at: [x + 1, y + 1], height: null }, { id: 'street', at: [x + 40, y], height: null }],
    })
    const found = beneath(extract, around(), 90, footprint)
    expect(found.map(({ id }) => id)).toEqual(['under', 'half', 'tree'])
    expect(found[0]!.share).toBeCloseTo(1, 3)
    expect(beneath(extract, around({ corrections: { under: { hidden: true } } }), 90, footprint).map(({ id }) => id)).toEqual(['half', 'tree'])
  })

  test('a large neighbour that goes deep into the building is announced too, and a shared wall is not', () => {
    // A building of 14 × 8 m turned by 38.6 degrees, as in a row of houses, with north at the top of the plan.
    const turned = (x: number, y: number, wide: number, deep: number): Point[] => {
      const [c, s] = [Math.cos((38.6 * Math.PI) / 180), Math.sin((38.6 * Math.PI) / 180)]
      return box(x, y, wide, deep).map(([u, v]) => [u * c - v * s, u * s + v * c])
    }
    const building = [{ outer: turned(0, 0, 14, 8), holes: [] }]
    const extract = town({
      neighbours: [
        // A tower of 20 × 30 m = 600 m² that goes 1.30 m in, along 4 m: 5.2 m², less than 1 % of it.
        neighbour('tower', turned(-18.7, 4, 20, 30)),
        // A wall of 0.30 m that two houses share along 8 m: 2.4 m².
        neighbour('wall', turned(13.7, 0, 20, 30)),
      ],
      trees: [],
    })
    expect(beneath(extract, around(), 90, building).map(({ id }) => id)).toEqual(['tower'])
  })
})

describe('the credits', () => {
  test('say who made the maps, and write out the address that the licence asks for', () => {
    const credits = creditsOf(town())
    expect(credits).toHaveLength(2)
    expect(creditLine({ credits })).toBe("Alentours : © les contributeurs d'OpenStreetMap (openstreetmap.org/copyright), Mapterhorn et ses sources")
  })
})
