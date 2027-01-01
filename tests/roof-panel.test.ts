import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { apply, type Project, type Roof, type RoofDormer } from '../src/core'
import { roofNow, troubles, unknownSides } from '../src/app/roofs/built'
import { changesOf, sharedBy, withAt } from '../src/app/roofs/changes'
import { DormerFields } from '../src/app/roofs/dormer-fields'
import { formOf, remembered, turned, withForm } from '../src/app/roofs/form'
import { roomsUnder } from '../src/app/roofs/headroom'
import { newOpening, slopesFor, titleOf } from '../src/app/roofs/openings'
import { RoofPanel } from '../src/app/roofs/roof-panel'
import { slopeText, toDegrees, toPercent } from '../src/app/roofs/slope-unit'
import { RoofContext, type RoofWork } from '../src/app/roofs/work'
import { projectRooms } from '../src/plan'
import { done, given } from './core-sample'
import { pitched, roofed, unknown } from './roofed-house'

const roofIn = (project: Project) => project.elements.roof as Roof
const house = (own: Record<string, unknown> = {}, settings = {}) => roofed([pitched(own)], settings)
/** The project once the panel has changed its roof. */
const changed = (project: Project, next: Roof) => done(project, changesOf(roofIn(project), next)).project
const reasonOf = (project: Project) => {
  const now = roofNow(project, roofIn(project))
  return now.is === 'waiting' ? now.reason : now.is
}
const ridgeOf = (project: Project) => {
  const now = roofNow(project, roofIn(project))
  return now.is === 'built' ? Math.max(...now.made.lines.flatMap(({ from, to }) => [from[2], to[2]])) : null
}

const window = { kind: 'window', id: 'w', side: 0, position: given(1.5), up: given(1), width: given(0.78), length: given(1.18) }
const L = { points: [[0, 0], [12, 0], [12, 5], [6, 5], [6, 10], [0, 10]] }

describe('the form of a roof', () => {
  test('has the name that an architect gives it', () => {
    const all = { 0: given(40), 1: given(40), 2: given(40), 3: given(40) }
    const upper = { height: given(2), slope: given(20) }
    const named = (own: Record<string, unknown>) => formOf(roofIn(house(own)))
    expect(named({ slopes: {} })).toBe('flat')
    expect(named({ slopes: { 0: given(10) } })).toBe('one')
    expect(named({})).toBe('two')
    expect(named({ slopes: all })).toBe('hips')
    expect(named({ slopes: all, sides: { 1: { gable: given(1) }, 3: { gable: given(1) } } })).toBe('half-hips')
    expect(named({ sides: { 0: { upper }, 2: { upper } } })).toBe('mansard')
    expect(named({ slopes: all, sides: { 1: { gable: given(1) } } })).toBe('mixed')
    // Two slopes that meet at a corner have no ridge between them.
    expect(named({ slopes: { 0: given(40), 1: given(40) } })).toBe('mixed')
  })

  test('keeps the slopes that were given, and gives the same one to a new slope', () => {
    const project = house()
    const hips = changed(project, withForm(roofIn(project), 'hips', { slopes: {} }))
    expect(Object.values(roofIn(hips).slopes)).toEqual(Array(4).fill(given(45)))
    // The four planes at 45° meet 6.00 / 2 = 3.00 m over the eaves: the ridge stays at 4.00 + 3.00 m.
    expect(ridgeOf(hips)).toBeCloseTo(7, 6)
  })

  test('invents no value: what nobody gave is unknown, and said', () => {
    const flat = house({ slopes: {} })
    const two = changed(flat, withForm(roofIn(flat), 'two', { slopes: {} }))
    expect(roofIn(two).slopes).toEqual({ 0: unknown, 2: unknown })
    expect(reasonOf(two)).toBe('il manque la pente du côté 1 et la pente du côté 3')

    const steep = house({ slopes: { 0: given(40), 2: given(50) } })
    // Two slopes that differ do not say what the third one is.
    expect(withForm(roofIn(steep), 'hips', { slopes: {} }).slopes).toEqual({ 0: given(40), 1: unknown, 2: given(50), 3: unknown })
    expect(withForm(roofIn(steep), 'half-hips', { slopes: {} }).sides).toEqual({ 1: { gable: unknown }, 3: { gable: unknown } })
    expect(withForm(roofIn(steep), 'mansard', { slopes: {} }).sides).toEqual({ 0: { upper: { height: unknown, slope: unknown } }, 2: { upper: { height: unknown, slope: unknown } } })
  })

  test('comes back with its values after another form was tried', () => {
    const roof = roofIn(house({ slopes: { 0: given(40), 2: given(50) }, sides: { 0: { overhang: given(0.5) } } }))
    const flat = withForm(roof, 'flat', { slopes: {} })
    expect([flat.slopes, flat.sides]).toEqual([{}, undefined])
    const back = withForm(flat, 'two', remembered(remembered({ slopes: {} }, roof), flat))
    expect([back.slopes, back.sides]).toEqual([roof.slopes, roof.sides])
  })

  test('turns: the ridge goes across, the overhangs stay where they are', () => {
    const project = house({ sides: { 0: { overhang: given(0.5) } } })
    const across = changed(project, turned(roofIn(project)))
    expect(roofIn(across).slopes).toEqual({ 1: given(45), 3: given(45) })
    expect(roofIn(across).sides).toEqual({ 0: { overhang: given(0.5) } })
    // The ridge is now over the middle of the 10.00 m: 4.00 + 5.00 m.
    expect(ridgeOf(across)).toBeCloseTo(9, 6)
  })

  test('is the same for a plan with a wing', () => {
    const roof = roofIn(house({ outline: L, slopes: { 0: given(35) } }))
    expect(formOf(roof)).toBe('one')
    expect(Object.keys(withForm(roof, 'hips', { slopes: {} }).slopes)).toHaveLength(6)
  })
})

describe('a value of the roof', () => {
  test('changes one thing, in one command, and goes away with what was around it', () => {
    const project = house()
    const past = withAt(roofIn(project), ['sides', 1, 'overhang'], given(0.4))
    expect(changesOf(roofIn(project), past)).toEqual([{ do: 'set', in: 'elements', id: 'roof', field: ['sides'], to: { 1: { overhang: given(0.4) } } }])
    expect(changesOf(past, withAt(past, ['sides', 1, 'overhang'], undefined))).toEqual([{ do: 'set', in: 'elements', id: 'roof', field: ['sides'], to: null }])
    expect(changesOf(past, past)).toEqual([])
  })

  test('is refused in the words of the core', () => {
    const project = house()
    const result = apply(project, changesOf(roofIn(project), withAt(roofIn(project), ['slopes', 0], given(95))), 'architect')
    expect(result.ok ? null : result.reason).toContain('0 et 90')
  })

  test('is one for several sides only when they all have it', () => {
    const project = house()
    expect(sharedBy(project, [given(45), given(45)])).toEqual({ is: 'number', value: 45 })
    expect(sharedBy(project, [given(45), given(30)])).toEqual({ is: 'mixed' })
    expect(sharedBy(project, [given(45), undefined])).toEqual({ is: 'mixed' })
    expect(sharedBy(project, [unknown, unknown])).toEqual({ is: 'unknown' })
    expect(sharedBy(project, [undefined, undefined])).toEqual({ is: 'absent' })
  })

  test('is a slope in degrees or in per cent', () => {
    expect(toPercent(45)).toBeCloseTo(100, 9)
    // tan 30° = 0.5774
    expect(toPercent(30)).toBeCloseTo(57.735, 3)
    expect(toDegrees(toPercent(37.5))).toBeCloseTo(37.5, 9)
    expect([slopeText(45, 'deg'), slopeText(30, 'percent').replace(/\s/g, ' ')]).toEqual(['45°', '57,7 %'])
  })

  test('that is missing marks its side', () => {
    const project = house({ slopes: { 0: unknown, 2: given(45) }, sides: { 1: { overhang: unknown } } })
    expect([...unknownSides(project, roofIn(project))].sort()).toEqual([0, 1])
  })
})

describe('the openings of a roof', () => {
  const trouble = (openings: unknown[], own: Record<string, unknown> = {}) => {
    const project = house({ openings, ...own })
    return troubles(project, roofIn(project))
  }

  test('say one by one why they are not in the roof', () => {
    // The slope is 3.00 × √2 = 4.24 m long: a window of 1.18 m at 3.50 m goes past the ridge.
    const found = trouble([window, { ...window, id: 'high', position: given(5), up: given(3.5) }, { ...window, id: 'open', position: given(7), up: unknown }])
    expect([...found.keys()]).toEqual(['high'])
    expect(found.get('high')).toMatch(/^Une fenêtre de toit .+\.$/)
    expect([...trouble([window], { slopes: {} }).values()]).toEqual(["Le toit est plat : elle n'est dans aucun versant."])
  })

  test('start without a place, with the sizes that the architect gave last', () => {
    const empty = house()
    expect(newOpening(empty, 'window', 'new', 2)).toEqual({ kind: 'window', id: 'new', side: 2, position: unknown, up: unknown, width: unknown, length: unknown })
    const project = house({ openings: [window] })
    const own = newOpening(project, 'window', 'new', 2)
    expect(own).toEqual({ kind: 'window', id: 'new', side: 2, position: unknown, up: unknown, width: given(0.78), length: given(1.18) })
    expect(titleOf({ ...roofIn(project), openings: [...roofIn(project).openings!, own] }, own)).toBe('Fenêtre de toit 2')
  })

  test('have their own roof, whose slopes are kept or asked', () => {
    expect(slopesFor('sides', {})).toEqual({ sides: unknown })
    expect(slopesFor('hipped', { sides: given(40) })).toEqual({ front: given(40), sides: given(40) })
    expect(slopesFor('flat', { sides: given(40) })).toEqual({})
  })
})

test('the height limit is asked only when a room under a slope needs it', () => {
  const rooms = (project: Project) => roomsUnder(project, projectRooms(project))
  expect(rooms(house({ slopes: {} }, { headroom: undefined }))).toEqual([])
  expect(rooms(house({}, { headroom: undefined }))).toMatchObject([{ name: 'Grenier', counted: null }])
  const [attic] = rooms(house())
  // 9.60 m long. From the outside of a wall, the ceiling is 1.80 m high at 1.80 − (1 − 0.2 × √2) = 1.0828 m: 9.60 × (6.00 − 2 × 1.0828) counts.
  expect(attic!.counted).toBeCloseTo(9.6 * (6 - 2 * 1.08284), 3)
  // The rest of 9.60 × 5.60 m is too low.
  expect(attic!.counted! + attic!.low).toBeCloseTo(9.6 * 5.6, 3)
})

describe('the panel', () => {
  const shown = (project: Project) =>
    renderToStaticMarkup(createElement(RoofPanel, { project, roof: 'roof', rooms: projectRooms(project), run: () => null })).replace(/[\u00a0\u202f]/g, ' ').replace(/&#x27;|’/g, "'")

  test('shows the heights that follow from the slopes', () => {
    const page = shown(house())
    expect(page).toContain('Faîtage <strong>+7,00')
    expect(page).toContain('Égout <strong>+4,00')
  })

  test('says in place what is missing, and fills in nothing', () => {
    const page = shown(house({ slopes: { 0: unknown, 2: unknown }, openings: [{ ...window, up: unknown }] }, { headroom: undefined }))
    expect(page).toContain("Ce toit n'a pas encore de volume : il manque la pente du côté 1 et la pente du côté 3.")
    expect(page).toContain('Côté 1, à compléter')
    expect(page).toMatch(/<input[^>]*aria-label="Pente"[^>]*placeholder="\?"[^>]*value=""/)
  })

  test('the equal panels of a dormer window are empty until they are given', () => {
    const front = { position: given(0.3), sill: given(0.5), width: given(1), height: given(0.8) }
    const dormer = { kind: 'dormer', id: 'd', side: 0, position: given(4), up: given(0.5), width: given(2), height: given(1.5), walls: given(0.15), slopes: { sides: given(30) } }
    const field = (own: object) => {
      const project = house({ openings: [{ ...dormer, window: { ...front, ...own } }] })
      const roof = roofIn(project)
      const work: RoofWork = { project, roof, now: roofNow(project, roof), part: 'd', choose: () => undefined, asked: null, ask: () => undefined, run: () => null, change: () => null }
      const fields = createElement(DormerFields, { own: roof.openings![0] as RoofDormer, at: (...at) => ['openings', 0, ...at], check: () => null })
      return renderToStaticMarkup(createElement(RoofContext, { value: work }, fields)).match(/<input[^>]*aria-label="Vantaux égaux"[^>]*>/)?.[0]
    }
    expect(field({})).toMatch(/placeholder="\?".*value=""/)
    expect(field({ panels: 1 })).toContain('value="1"')
  })
})
