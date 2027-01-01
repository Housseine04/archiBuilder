import { describe, expect, test } from 'vitest'
import type { CroquisId } from '../src/core/types'
import { CROQUIS } from '../src/croquis'
import { walkFrom } from '../src/croquis/route'
import { sunOf } from '../src/croquis/sunlight'
import type { Polygon } from '../src/plan'
import { boxesMeet } from '../src/plan/polygon'
import { emptyProject } from '../src/project'
import { incompleteVilla, sampleVilla } from '../src/samples/villa'
import { add, after, building, given, set, unknown } from './core-sample'
import { croquisOf, subject, textsOf, withChoices } from './croquis-house'

/** The villa is drawn several times. */
const SLOW = 60_000

/** 10 × 8 m from axis to axis, walls of 0.19 + 0.16 + 0.05 = 0.40 m, two storeys of 3.05 m, north towards the top of the plan. */
const house = after(building(2), [
  { do: 'settings', field: ['north'], to: given(90) },
  { do: 'settings', field: ['location'], to: { latitude: 48.85, longitude: 2.35 } },
  add('elements', {
    id: 'entrance', type: 'opening', storey: 'S0', name: 'P1', wall: 'south0', kind: 'door',
    position: given(6), width: given(1), sill: given(0), height: given(2.1), leaf: { hinge: 'start', side: 'left' },
  }),
])
const says = (id: CroquisId) => textsOf(croquisOf(house, id))

describe('facts that the app writes', () => {
  test('the site gives the area on the ground and the way in', () => {
    // 10.40 × 8.40 = 87.36 m².
    expect(says('site')).toContain('Emprise 87 m²')
    expect(says('site').some((text) => text.startsWith('Accès'))).toBe(true)
  })

  test('the façades give their glass and the hours of sun', () => {
    const facades = says('facades')
    // South, on both storeys: 2 × 1.50 × 1.35 = 4.05 m² of glass.
    // Walls up to the underside of the next slab: 10 × (2.85 + 2.85) = 57 m². 4.05 / 57 = 7.1 %.
    expect(facades).toContain('Verre : 7 % de la façade')
    expect(facades.filter((text) => text === 'Verre : 0 % de la façade')).toHaveLength(3)
    // On 21 December the sun rises in the south-east and sets in the south-west: a façade to the south has it all day, one to the north never.
    expect(facades.some((text) => /^Soleil : 8 h( 10| 20)? le 21 déc\./.test(text))).toBe(true)
    expect(facades.some((text) => text.startsWith('Soleil : 0 h le 21 déc.'))).toBe(true)
  })

  test('the sun at noon is as high as the latitude says', () => {
    // 90 - 48.85 + 23.44 = 64.6° in June, 90 - 48.85 - 23.44 = 17.7° in December.
    const sun = sunOf(house)!
    expect(sun.at('summer', 12).altitude).toBeCloseTo(64.6, 0)
    expect(sun.at('winter', 12).altitude).toBeCloseTo(17.7, 0)
    // North is at the top of the plan, so the sun of noon is at its bottom.
    expect(sun.at('winter', 12).towards[1]).toBeLessThan(-0.9)
  })

  test('the plans share the rooms between those that serve and those that are served', () => {
    // Neither « Séjour » nor « Chambre » serves. Once the bedroom is called a bathroom, it is 3.75 m wide and the living room 5.75 m:
    // 3.75 / (3.75 + 5.75) = 39.5 %.
    expect(says('plans')).toContain('Espaces servants : 0 % des pièces')
    const bathrooms = after(house, [set('bedroom0', ['name'], 'Salle de bains'), set('bedroom1', ['name'], 'WC')])
    expect(textsOf(croquisOf(bathrooms, 'plans'))).toContain('Espaces servants : 39 % des pièces')
  })

  test('the architect decides what serves', () => {
    const chosen = withChoices(house, { serving: { bedroom0: true, bedroom1: true } })
    expect(textsOf(croquisOf(chosen, 'plans'))).toContain('Espaces servants : 39 % des pièces')
  })

  test('the volume of the villa is a block, a set-back and a hollow', () => {
    const volume = textsOf(croquisOf(sampleVilla(), 'volume'))
    // Outside faces 0.45 m from the inside ones: the plan of 14 × 11 m with two cut corners and its walls cover 168 m².
    expect(volume).toEqual(['168 m² × 9,75 m', 'Retiré : 62 m² au R+2', 'Creusé : 7 m² au R+1'])
  }, SLOW)
})

describe('the section of a tall building with a basement', () => {
  // Five storeys of 3.05 m, the lowest under the ground, cut from south to north through the windows: the sun comes from the left.
  const tower = after(building(5), [
    { do: 'settings', field: ['north'], to: given(90) },
    { do: 'settings', field: ['location'], to: { latitude: 48.85, longitude: 2.35 } },
    ...Array.from({ length: 6 }, (_, i) => set(`L${i}`, ['elevation'], given(Math.round((i - 1) * 305) / 100), 'levels')),
    add('sections', { id: 'C', name: 'CC', from: [1.7, -2], to: [1.7, 10] }),
  ])

  test('keeps the names of the suns on the sheet', () => {
    const section = croquisOf(withChoices(tower, { section: 'C' }), 'section')
    const suns = section.notes.filter(({ text }) => text.includes('midi :'))
    expect(suns).toHaveLength(2)
    for (const { text, box } of suns) {
      expect(box.minX, text).toBeGreaterThan(0)
      expect(box.maxX, text).toBeLessThan(section.width)
    }
    const [a, b] = suns.map(({ box }) => box)
    expect(boxesMeet(a!, b!)).toBe(false)
  })

  test('draws the ground outside only', () => {
    // The façades go on from one storey to the next: nothing in them shows where the ground is.
    const whole = after(tower, ['south', 'north'].flatMap((side) => Array.from({ length: 5 }, (_, i) => set(`${side}${i}`, ['top'], { level: `L${i + 1}` }))))
    const section = croquisOf(withChoices(whole, { section: 'C' }), 'section')
    // 5 × 3.05 = 15.25 m, the cellar included, in 168 mm: 10 mm for a metre. From one outer face to the other 8.40 m, so 84 mm.
    const [GROUND, scale] = [63, 10]
    const strips = section.drawing.flatMap((trace) => (trace.kind === 'fill' ? trace.rings : []))
      .filter((ring) => ring.every(([, y]) => y > GROUND - 10 && y < GROUND + 1)).map((ring) => ring.map(([x]) => x)).map((xs) => [Math.min(...xs), Math.max(...xs)] as const)
    // The ground begins at 10 mm from one side of the sheet and ends at 22 mm from the other one.
    const left = strips.filter(([from, to]) => from < 11 && to > 50).map(([, to]) => to)
    const right = strips.filter(([, to]) => to > section.width - 23).map(([from]) => from).filter((from) => from < 250)
    expect(Math.min(...right) - Math.max(...left)).toBeCloseTo(8.4 * scale, -0.3)
  })
})

describe('what the project does not say', () => {
  test('without north or place, nothing is said of the sun', () => {
    const blind = { ...house, settings: { ...house.settings, north: unknown, location: null } }
    for (const id of CROQUIS) expect(textsOf(croquisOf(blind, id)).join(), id).not.toMatch(/soleil|déc\.|juin|nord|sud/i)
    expect(croquisOf(blind, 'section').missing).toContain('Rayons du soleil non dessinés : donnez le nord et le lieu du projet.')
    expect(croquisOf(blind, 'facades').missing).toContain('Heures de soleil non écrites : donnez le nord et le lieu du projet.')
  })

  test('with the north and without the place, the shadow of the drawing falls to the north', () => {
    const site = croquisOf({ ...house, settings: { ...house.settings, location: null } }, 'site')
    expect(textsOf(site)).toContain('Ombres de dessin, à 45°')
    // North is at the top of the plan. The building is 8.40 m deep at 9 mm for a metre: 125 - 38 = 87 mm to 125 + 38 = 163 mm on the sheet.
    const isIn = (places: readonly (readonly [number, number])[], from: number, to: number) => {
      const [x, y] = [0, 1].map((k) => places.reduce((sum, place) => sum + place[k as 0 | 1], 0) / places.length) as [number, number]
      return x > 140 && x < 200 && y > from && y < to
    }
    const strokesIn = (from: number, to: number) => site.drawing.filter((trace) => trace.kind === 'fill' && isIn(trace.rings.flat(), from, to)).length
    expect(strokesIn(163, 195)).toBeGreaterThan(10)
    expect(strokesIn(55, 87)).toBeLessThan(strokesIn(163, 195) / 2)
  })

  test('without the height of the last storey, no height is written', () => {
    const open = incompleteVilla()
    for (const id of CROQUIS) expect(textsOf(croquisOf(open, id)).join(), id).not.toMatch(/Hauteur|× \d/)
    expect(croquisOf(open, 'angle').missing.join()).toContain('Hauteur du bâtiment')
  }, SLOW)

  test('a room whose name says nothing is asked about', () => {
    const plain = after(house, [set('bedroom0', ['name'], 'Pièce bleue')])
    expect(croquisOf(plain, 'plans').missing).toContain('Servant ou servi ? Le nom ne le dit pas : Pièce bleue.')
    expect(textsOf(croquisOf(plain, 'plans')).join()).not.toContain('servants')
  })

  test('one does not walk through a partition', () => {
    // The partition is 10 cm thick, less than a step. With its door the bedroom is reached, and without it the sheet says so.
    expect(croquisOf(house, 'plans').missing.join()).not.toContain('Aucune porte')
    const closed = after(house, [{ do: 'remove', from: 'elements', id: 'door0' }])
    expect(croquisOf(closed, 'plans').missing).toContain('Aucune porte ne mène à : Chambre. Parcours non dessiné.')
  })

  test.each([0.05, 0.1, 0.2])('nor through a slanted one of %s m, and around its end', (thick) => {
    // Two rooms on both sides of a line from (4, 0) to (5, 6), then the passage at its end.
    const [left, right]: Polygon[] = [
      { outer: [[0, 0], [4, 0], [5, 6], [0, 6]], holes: [] }, { outer: [[4 + thick, 0], [9, 0], [9, 6], [5 + thick, 6]], holes: [] },
    ]
    const walk = walkFrom([1, 1], [left!, right!])
    expect(walk.to([3, 3])).not.toBeNull()
    expect(walk.to([7, 1])).toBeNull()
    const way = walkFrom([1, 1], [left!, right!, { outer: [[0, 6], [9, 6], [9, 7], [0, 7]], holes: [] }]).to([7, 1])!
    expect(Math.max(...way.map(([, y]) => y))).toBeGreaterThan(6)
  })

  test('an empty project gives six croquis that say what they need', () => {
    for (const id of CROQUIS) expect(croquisOf(emptyProject('empty', 'Vide'), id).missing.length, id).toBeGreaterThan(0)
  })

  test('neighbours are drawn when they are given, and asked for when they are not', () => {
    expect(croquisOf(house, 'site').missing.join()).toContain('Voisins')
    expect(subject(house, [{ footprint: [{ outer: [[14, 0], [20, 0], [20, 8], [14, 8]], holes: [] }], height: 6 }]).neighbours).toHaveLength(1)
  })
})
