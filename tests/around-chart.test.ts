import { describe, expect, test } from 'vitest'
import { createChart } from '../src/around/chart'
import { worldBuildings, worldNature, worldStreets } from '../src/around/sources/overture'
import { area } from '../src/plan/polygon'
import { world, type Shown } from './around-world'

/** A square in sixteenths of a tile. */
const square = (x: number, y: number, side: number): Array<[number, number]> => [[x, y], [x + side, y], [x + side, y + side], [x, y + side]]
const names = (fr: string | undefined, primary: string) => JSON.stringify({ primary, ...(fr && { common: { fr } }) })

const base: Shown[] = [
  { layer: 'water', kind: 3, places: square(0, 0, 8), properties: { class: 'canal' } },
  { layer: 'water', kind: 3, places: square(8, 8, 8), properties: { class: 'canal', level: -2 } },
  { layer: 'land_use', kind: 3, places: square(8, 0, 8), properties: { class: 'park' } },
  { layer: 'land_use', kind: 3, places: square(0, 8, 8), properties: { class: 'residential' } },
]
const themes: Record<'base' | 'divisions' | 'transportation' | 'buildings', Shown[]> = {
  base,
  divisions: [
    { layer: 'division', kind: 1, places: [[4, 4]], properties: { subtype: 'locality', class: 'town', names: names(undefined, 'Lokeren') } },
    { layer: 'division', kind: 1, places: [[8, 8]], properties: { subtype: 'locality', class: 'city', names: names('Gand', 'Gent') } },
  ],
  transportation: [
    { layer: 'segment', kind: 2, places: [[0, 4], [4, 4]], properties: { subtype: 'road', class: 'residential', names: names('Rue courte', 'Korte straat') } },
    { layer: 'segment', kind: 2, places: [[16, 8], [0, 8]], properties: { subtype: 'road', class: 'residential', names: names('Rue courte', 'Korte straat') } },
    { layer: 'segment', kind: 2, places: [[0, 2], [16, 2]], properties: { subtype: 'road', class: 'footway', names: names('Sentier', 'Pad') } },
    { layer: 'segment', kind: 2, places: [[0, 12], [16, 12]], properties: { subtype: 'rail', class: 'standard_gauge' } },
  ],
  buildings: [{ layer: 'building', kind: 3, places: square(2, 2, 2), properties: { id: 'a' } }],
}

describe('the plan for the pin', () => {
  test('far away it shows the towns, in French where the map has it, the largest first', async () => {
    const { ask, asked } = world(themes)
    const { names: shown } = await createChart(ask)({ zoom: 8, column: 130, row: 85 })
    expect(shown.map(({ text }) => text)).toEqual(['Gand', 'Lokeren'])
    expect(shown[0]!.at).toEqual([0.5, 0.5])
    // The date of the map, then its towns only.
    expect(new Set(asked.slice(1).map((url) => url.split('/').at(-1)))).toEqual(new Set(['divisions.pmtiles']))
  })

  test('near, each street has its name once, along its longest piece and never upside down', async () => {
    const { outlines, names: shown } = await createChart(world(themes).ask)({ zoom: 14, column: 8390, row: 5496 })
    expect(shown).toMatchObject([{ text: 'Rue courte', room: 1, turn: 0 }])
    expect(outlines.street.starts).toHaveLength(2)
    expect(outlines.path.starts).toHaveLength(1)
    expect(outlines.rail.starts).toHaveLength(1)
    expect(outlines.building.starts).toHaveLength(1)
  })

  test('near, water comes from the coarser square, at its own place', async () => {
    // 8390 = 4 × 2097 + 2 and 5496 = 4 × 1374: this square is the third from the left in the upper row of the coarser one,
    // which has water in its left half. The square before it is all water, this one has none.
    const chart = createChart(world(themes).ask)
    expect((await chart({ zoom: 14, column: 8390, row: 5496 })).outlines.water.starts).toHaveLength(0)
    expect((await chart({ zoom: 14, column: 8389, row: 5496 })).outlines.water.points).toEqual(Float32Array.from([-1, 0, 1, 0, 1, 2, -1, 2]))
  })

  test('a canal under the ground is not drawn', async () => {
    const { outlines } = await createChart(world(themes).ask)({ zoom: 12, column: 2097, row: 1374 })
    expect(outlines.water.points).toEqual(Float32Array.from([0, 0, 0.5, 0, 0.5, 0.5, 0, 0.5]))
  })
})

describe('the neighbourhood abroad', () => {
  const centre = { latitude: 48.8531, longitude: 2.369 }

  test('open water and parks are kept, a canal under the square and the districts are not', async () => {
    const { grounds } = await worldNature(world(themes).ask, '2026-12-16.0', centre)
    expect(new Set(grounds.map(({ kind }) => kind))).toEqual(new Set(['green', 'water']))
    // Water fills a quarter of each tile of 3,2 km: it cannot be larger than the square that was asked, of 660 m.
    expect(grounds.filter(({ kind }) => kind === 'water').reduce((sum, one) => sum + area(one.area), 0)).toBeLessThanOrEqual(660 * 660 + 1)
  })

  test('a building without a height keeps it unknown', async () => {
    // The centre is at 8299,82 and 5636,80 in the numbers of zoom 14: 13 sixteenths from the west and from the north of its tile.
    const near = world({ buildings: [
      { layer: 'building', kind: 3, places: square(13, 13, 1), properties: { id: 'a', num_floors: 4 } },
      { layer: 'building', kind: 3, places: square(13, 13, 1), properties: { id: 'b' } },
      { layer: 'building', kind: 3, places: square(13, 13, 1), properties: { id: 'c', height: 12 } },
    ] })
    const found = await worldBuildings(near.ask, '2026-12-16.0', centre)
    expect(found.map(({ id, height, storeys, volume }) => ({ id, height, storeys, volume }))).toEqual([
      { id: 'o-a', height: null, storeys: 4, volume: null }, { id: 'o-b', height: null, storeys: null, volume: null }, { id: 'o-c', height: 12, storeys: null, volume: null },
    ])
  })

  test('a street has the width that the map gives, one in a tunnel is not drawn', async () => {
    const road = (row: number, more: Record<string, string>): Shown => ({ layer: 'segment', kind: 2, places: [[12, row], [14, row]], properties: { subtype: 'road', class: 'residential', ...more } })
    const { ask } = world({ transportation: [
      road(13, { width_rules: '[{"value":10}]' }), road(12, { class: 'footway', width_rules: '[{"value":2}]' }), road(14, { road_flags: '[{"values":["is_tunnel"]}]' }),
    ] })
    const streets = await worldStreets(ask, '2026-12-16.0', centre)
    const areas = (kind: string) => streets.filter((one) => one.kind === kind).reduce((sum, one) => sum + area(one.area), 0)
    // One tile is 40 075 km × cos 48,85° ÷ 16 384 = 1609 m wide on the sphere: two sixteenths of it are 201 m.
    expect(areas('street') / 10).toBeGreaterThan(199)
    expect(areas('street') / 10).toBeLessThan(213)
    expect(areas('street') / areas('pavement')).toBeCloseTo(5, 0)
    expect(streets).toHaveLength(2)
  })
})
