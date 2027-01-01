import type { Point, Surroundings, Value } from '../src/core/types'
import type { Extract, Neighbour } from '../src/around/types'

/** An invented neighbourhood, for the tests. */
export const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })
export const unknown: Value = { status: 'unknown' }

/** A rectangle from its south-west corner. */
export const box = (x: number, y: number, wide: number, deep: number): Point[] => [[x, y], [x + wide, y], [x + wide, y + deep], [x, y + deep]]

export const neighbour = (id: string, outer: Point[], own: Partial<Neighbour> = {}): Neighbour =>
  ({ id, footprint: [{ outer, holes: [] }], volume: null, height: null, storeys: null, under: null, ...own })

/** A ground that rises by 1 m every 20 m to the north, 30 m above the sea in the middle. */
export function town(own: Partial<Extract> = {}): Extract {
  const [reach, step] = [330, 5]
  const across = (2 * reach) / step + 1
  return {
    format: 1, id: 'town', centre: { latitude: 50.85, longitude: 4.35 }, radius: 300, collected: '2027-01-01',
    sources: [
      { id: 'osm', gives: 'Bâtiments', credit: "© les contributeurs d'OpenStreetMap", link: 'https://www.openstreetmap.org/copyright', licence: 'ODbL', edition: '2026-12-16.0' },
      { id: 'mapterhorn', gives: 'Relief', credit: 'Mapterhorn et ses sources', link: 'https://mapterhorn.com/attribution', licence: 'Licences ouvertes', edition: '2027-01-01' },
    ],
    relief: { reach, step, across, heights: Float64Array.from({ length: across * across }, (_, i) => 30 + (Math.floor(i / across) * step - reach) / 20) },
    neighbours: [], trees: [], grounds: [], hasDrawnStreets: false, ...own,
  }
}

export const around = (own: Partial<Surroundings> = {}): Surroundings => ({
  extract: 'town', at: [0, 0], zero: given(30), heights: { storey: unknown, building: unknown, tree: unknown }, corrections: {}, credits: [], ...own,
})
