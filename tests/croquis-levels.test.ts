import { describe, expect, test } from 'vitest'
import type { CroquisId, Dig, Project } from '../src/core/types'
import { CROQUIS } from '../src/croquis'
import { footprintsOf, wallsHere } from '../src/croquis/envelope'
import { cutEarth } from '../src/croquis/earth'
import { railsOf } from '../src/croquis/rails'
import { roomsCut } from '../src/croquis/rooms-cut'
import { stepsOf } from '../src/croquis/steps'
import { stairsTo } from '../src/croquis/ways'
import { contains } from '../src/plan/polygon'
import { add, given, unknown } from './core-sample'
import { halfLevels, hipped } from './croquis-homes'
import { croquisOf, strokesOf, subject, textsOf } from './croquis-house'
import { at, box, choose } from './levels-house'

/** Each house is drawn several times. */
const SLOW = 60_000

const says = (project: Project, id: CroquisId) => textsOf(croquisOf(project, id))
const floorOf = (project: Project, name: string) => subject(project).storeys.find(({ storey }) => storey.name === name)!

describe('a house under a hipped roof, with a cellar in a slope', () => {
  const house = hipped()

  test('every croquis is drawn, and only the neighbours are asked for', () => {
    for (const id of CROQUIS) expect(croquisOf(house, id).missing, id).toEqual(id === 'site' ? ['Voisins non donnés.'] : [])
  }, SLOW)

  test('its height is the one of the ridge', () => {
    // The eaves are at +5.60 and the ridge is 8.00 / 2 = 4.00 m further in: 5.60 + 4.00 × tan 35° = 8.40 m.
    expect(says(house, 'angle')).toContain('Hauteur 8,40 m')
    expect(says(house, 'facades')).toContain('Hauteur 8,40 m')
  }, SLOW)

  test('the volume is a block up to the eaves, then a roof; the cellar is no part of it', () => {
    // 12.00 × 8.00 = 96 m², from the ground floor to the eaves.
    expect(says(house, 'volume')).toEqual(['96 m² × 5,60 m', 'Pente de 35°, sommet à 8,40 m'])
    expect(stepsOf(subject(house)).steps.map(({ id }) => id)).toEqual(['block', 'roof'])
  }, SLOW)

  test('the site says how high the land is against the walls', () => {
    // From −0.80 in the street, at y = −10, to +0.40 in the garden, at y = 18: 1.20 / 28 = 0.0429 per metre.
    // In front, at y = −0.30: −0.80 + 9.70 × 0.0429 = −0.38. Behind, at y = 7.70: −0.80 + 17.70 × 0.0429 = −0.04.
    expect(says(house, 'site')).toContain('Sol de −0,38 à −0,04 au pied du bâtiment')
  }, SLOW)

  test('the earth of the section goes around the cellar', () => {
    // Outside, the walls are at −0.30 and 11.70, and the raft ends at −2.60 − 0.26 = −2.86.
    const built = [{ outer: box(-0.3, -2.86, 11.7, 5.6).points, holes: [] }]
    const { polygons } = cutEarth(subject(house), house.sections.BB!, built)
    const isEarth = (place: [number, number]) => polygons.some((polygon) => contains(polygon, place))
    expect([isEarth([-0.5, -1]), isEarth([11.9, -1]), isEarth([5, -3])]).toEqual([true, true, true])
    expect([isEarth([5, -1]), isEarth([-0.5, 0.1])]).toEqual([false, false])
  })

  test('a ramp that goes further than the paper stops at its edge', () => {
    const open = { hold: 'nothing' } as const
    const ramp: Dig = { id: 'ramp', kind: 'ramp', path: { points: [[-6, -30], [-6, 2]] }, width: given(3), from: { level: 'zero', offset: given(-0.6) }, to: { level: 'zero', offset: given(-2) }, left: open, right: open }
    const ground = house.settings.ground!
    const withRamp = { ...house, settings: { ...house.settings, ground: { ...ground, digs: [...ground.digs, ramp] } } }
    const { drawing, width, height } = croquisOf(withRamp, 'volume')
    const spots = drawing.flatMap((trace) => (trace.kind === 'line' ? trace.points : trace.rings.flat()))
    expect(spots.filter(([x, y]) => x < 0 || x > width || y < 0 || y > height)).toEqual([])
  }, SLOW)

  test('the plan of a cellar is a sheet like the others', () => {
    // 11.40 × 7.40 m inside, less a partition of 0.10 × 7.40: 84.36 − 0.74 = 83.6 m² on each of the three storeys.
    expect(says(house, 'plans').filter((text) => text === '84 m² de pièces')).toHaveLength(3)
  }, SLOW)

  test('a partition under the slopes is cut like any wall, though it stops far under the ridge', () => {
    const light = wallsHere(house, floorOf(house, 'Étage')).find(({ wall }) => wall.id === 'first-light')!
    expect(light.isLow).toBe(false)
  })

  test('the railing climbs with the steps', () => {
    // 2.90 m in 16 risers of 0.181 m: at the first nosing the rail is at 0.18 + 0.90 = 1.08 m, at the last one at 2.90 + 0.90 = 3.80 m.
    const heights = railsOf(subject(house)).flatMap(({ from, to, weight }) => (weight === 'edge' ? [from[2], to[2]] : []))
    expect(Math.min(...heights)).toBeCloseTo(1.08, 2)
    expect(Math.max(...heights)).toBeCloseTo(3.8, 2)
  })

  test('the façades count the glass against the walls that one sees', () => {
    // South: 4.00 × 2.30 + 2 × 1.20 × 1.25 = 12.2 m² of glass. Walls of 11.40 m: 2.64 m high on the ground floor and 2.70 m above it, 60.9 m². 12.2 / 60.9 = 20 %.
    expect(says(house, 'facades')).toContain('Verre : 20 % de la façade')
  }, SLOW)
})

describe('a house with half levels', () => {
  const house = halfLevels()

  test('every croquis is drawn, and only the site is asked about', () => {
    for (const id of CROQUIS) expect(croquisOf(house, id).missing, id).toEqual(id === 'site' ? ['Voisins et limites du terrain non donnés.'] : [])
  }, SLOW)

  test('the lower half is a set-back of the block', () => {
    // Outside 12.60 × 8.60 = 108 m², from the land at −0.15 to the roof at +5.60: 5.75 m. The lower half covers 6.40 × 8.60 = 55 m².
    expect(says(house, 'volume')).toEqual(['108 m² × 5,75 m', 'Retiré : 55 m² au-dessus du niveau Salon'])
    expect(says(house, 'site')).toEqual(expect.arrayContaining(['Emprise 108 m²', 'Sol à −0,15']))
  }, SLOW)

  test('the walls of one half close no ring, and its rooms are still part of the building', () => {
    const { storeys } = footprintsOf(subject(house))
    const covers = (name: string, place: [number, number]) => storeys.find(({ floor }) => floor.storey.name === name)!.polygons.some((polygon) => contains(polygon, place))
    expect([covers('Salon', [9, 4]), covers('Salon', [3, 4]), covers('RDC', [3, 4]), covers('RDC', [9, 4])]).toEqual([true, false, true, false])
  })

  test('each room ends at its own ceiling', () => {
    const found = subject(house)
    // The garage is under the living room at +1.40, the kitchen under the bedrooms at +2.80, the living room under its roof at +4.20, the bedrooms under theirs at +5.60.
    const tops = found.storeys.flatMap((floor) => roomsCut(found, floor, house.sections.AA!, []).map(({ level, space }) => [level, Math.max(...space.outer.map(([, z]) => z))]))
    expect(tops.map((pair) => pair.map((value) => Math.round(value * 100) / 100))).toEqual([[-1.4, 1.4], [0, 2.8], [1.4, 4.2], [2.8, 5.6]])
  })

  test('each flight arrives on the next half', () => {
    const found = subject(house)
    expect(found.storeys.map((floor) => [floor.storey.name, stairsTo(found, floor).map(({ storey }) => house.storeys[storey]!.name)])).toEqual([
      ['Garage', []], ['RDC', ['Garage']], ['Salon', ['RDC']], ['Chambres', ['Salon']],
    ])
  })

  test('a duct is no room: it has no area and is not asked about', () => {
    // Bedroom 5.60 × 3.95 = 22.1 m². Office 5.60 × 3.95 less the duct and its walls, 0.85 × 1.05: 21.2 m². 43 m² in all.
    const plans = croquisOf(house, 'plans')
    expect(textsOf(plans)).toContain('43 m² de pièces')
    expect(plans.missing).toEqual([])
  }, SLOW)
})

describe('what a storey shows of its neighbours', () => {
  const lift = (top: unknown) => add('elements', {
    id: 'lift', type: 'lift', storey: 'cellar', name: 'Ascenseur', outline: box(4, 5.5, 5.4, 7), base: at('low'), top,
  })

  test('a lift whose end is not known is drawn as far as its levels are known', () => {
    // It goes up to a roof without a height, so it goes through the first floor, like a lift that ends 2.40 m above it.
    const open = hipped(add('levels', { id: 'sky', name: 'Toit', elevation: unknown }), lift(at('sky')))
    const drawn = (project: Project) => strokesOf(croquisOf(project, 'plans'))
    expect(drawn(open)).toEqual(drawn(hipped(lift(at('high', 2.4)))))
    expect(drawn(open).length).toBeGreaterThan(drawn(hipped()).length)
  }, SLOW)

  test('without a height of the land, the croquis say that they draw it at level 0,00', () => {
    const flat = halfLevels(choose('groundLevel', given(0)))
    const open = halfLevels(choose('groundLevel', unknown))
    expect(croquisOf(flat, 'angle').missing).toEqual([])
    expect(croquisOf(open, 'angle').missing).toEqual(['Hauteur du sol non donnée : il est tracé au niveau 0,00.'])
  }, SLOW)
})
