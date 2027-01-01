import { describe, expect, test } from 'vitest'
import type { Command, Path } from '../src/core'
import { planDrawing, sectionDrawing } from '../src/draw'
import { createShaper } from '../src/shapes'
import { createSolid } from '../src/view/solids'
import { createFloor } from '../src/view/walk'
import { add, after, done, given, set, unknown } from './core-sample'
import { drawn, segmentsOf, withSettings } from './draw-reading'
import { at, box, element, extent, isClosed, path, project, shapesOf, topAt, volume } from './shapes-building'

describe('a stair whose thickness is not known', () => {
  const stair = (line: Path, own: Record<string, unknown> = {}): Command => element('stair', 's', {
    name: 'Escalier', path: line, width: given(1.2), risers: given(16), from: at('floor'), to: at('above'), thickness: unknown, ...own,
  })
  const U = path([0, 0], [0, 2.56], [1.3, 2.56], [1.3, 0])
  const STRAIGHT = path([0, 0], [4.5, 0])

  test.each<[string, Path, Record<string, unknown>]>([
    ['in one flight', STRAIGHT, {}],
    ['with a landing', path([0, 0], [5.2, 0]), { landings: [{ at: given(2.1), length: given(1) }] }],
    ['in the shape of a U', U, { corners: 'landing' }],
    ['that turns', path([0, 0], [2.2, 0], [2.2, 2.3]), {}],
  ])('%s shows its steps at their heights, as a closed volume, and says what is missing', async (_, line, own) => {
    const [known, waiting] = [await shapesOf(stair(line, { ...own, thickness: given(0.15) })), await shapesOf(stair(line, own))]
    const [whole, steps] = [known.get('s')!.pieces[0]!, waiting.get('s')!.pieces[0]!]
    expect(isClosed(steps)).toBe(true)
    expect(volume(steps)).toBeLessThan(volume(whole))
    const { x: [left, right], y: [bottom, top] } = extent(whole)
    for (let x = left + 0.013; x < right; x += 0.1) {
      for (let y = bottom + 0.017; y < top; y += 0.1) {
        const height = topAt(whole, [x, y])
        if (height === undefined) expect(topAt(steps, [x, y])).toBeUndefined()
        else expect(topAt(steps, [x, y])).toBeCloseTo(height, 4)
      }
    }
    expect(waiting.get('s')!.incomplete).toEqual(["L'escalier « Escalier » n'est montré que par ses marches : il manque l'épaisseur de sa paillasse."])
  })

  test('can be walked up', async () => {
    const shapes = await shapesOf(stair(STRAIGHT), element('slab', 'deck', { outline: box(4.5, -2, 8, 2), holes: [], assembly: 'deck', top: at('above') }))
    const solids = [...shapes.values()].map(createSolid)
    expect(createFloor(() => solids).walk([-0.5, 0, 0], 6, 0)).toEqual([5.5, 0, 3].map((value) => expect.closeTo(value, 3)))
  })

  test('is whole on the plan, and has the fill of what is not known in a section', async () => {
    const house = withSettings(after(project(stair(STRAIGHT)), [add('sections', { id: 'a', name: 'AA', from: [-1, 0], to: [6, 0] })]))
    expect(segmentsOf(drawn(planDrawing(house, 'ground')), 'incomplete')).toEqual([])
    const shaper = await createShaper()
    shaper.update(house)
    const section = drawn(sectionDrawing(house, 'a', shaper.all()))
    expect(section.marks.flatMap((mark) => (mark.kind === 'area' ? [mark.ink] : []))).not.toContain('cut-fill')
    expect(section.marks.filter((mark) => mark.kind === 'area' && mark.ink === 'incomplete')).toHaveLength(1)
    // 16 risers and 15 treads at least.
    expect(segmentsOf(section, 'incomplete').length).toBeGreaterThanOrEqual(31)
  })

  test('has no volume while another value is missing too', async () => {
    expect((await shapesOf(stair(STRAIGHT, { width: unknown }))).get('s')).toMatchObject({
      pieces: [], incomplete: ["L'escalier « Escalier » n'a pas encore de volume : il manque sa largeur et l'épaisseur de sa paillasse."],
    })
  })
})

describe('a lift that goes to a level whose height is not known', () => {
  const ROOF = add('levels', { id: 'roof', name: 'Toiture', elevation: unknown })
  const lift = (own: Record<string, unknown> = {}): Command =>
    element('lift', 'l', { name: 'Ascenseur', outline: box(0, 0, 1.6, 1.9), base: at('floor'), top: at('roof'), ...own })

  test('is shown up to the last known level on its way', async () => {
    const shape = (await shapesOf(ROOF, lift())).get('l')!
    expect(extent(...shape.pieces)).toEqual({ x: [0, 1.6], y: [0, 1.9], z: [0, 3] })
    expect(isClosed(shape.pieces[0]!)).toBe(true)
    expect(shape.incomplete).toEqual(["L'ascenseur « Ascenseur » n'est montré que jusqu'au niveau « R+1 » : il manque la hauteur du niveau « Toiture »."])
  })

  test('is shown up to its own level when only the distance to it is missing', async () => {
    const shape = (await shapesOf(lift({ top: at('above', unknown) }))).get('l')!
    expect(extent(...shape.pieces).z).toEqual([0, 3])
    expect(shape.incomplete).toEqual(["L'ascenseur « Ascenseur » n'est montré que jusqu'au niveau « R+1 » : il manque le décalage de son haut."])
  })

  test('starts at the first known level when its pit is not known', async () => {
    const shape = (await shapesOf(lift({ base: at('floor', unknown), top: at('above', 2.5) }))).get('l')!
    expect(extent(...shape.pieces).z).toEqual([0, 5.5])
    expect(shape.incomplete).toEqual(["L'ascenseur « Ascenseur » n'est montré qu'à partir du niveau « RDC » : il manque le décalage de son bas."])
  })

  test('stays an outline when no level above its base is known', async () => {
    const shape = (await shapesOf(ROOF, lift({ storey: 'first', base: at('above') }))).get('l')!
    expect(shape).toMatchObject({ pieces: [], outline: { z: 3 }, incomplete: [
      "L'ascenseur « Ascenseur » n'a pas encore de volume : il manque la hauteur du niveau « Toiture ».",
    ] })
  })

  test('changes with the level where it stops, and grows once the last one is known', async () => {
    const house = after(project(ROOF, lift()), [
      add('sections', { id: 'a', name: 'AA', from: [-1, 1], to: [3, 1] }), add('elevations', { id: 'south', name: 'Façade sud', towards: 90 }),
    ])
    const higher = done(house, [set('above', ['elevation'], given(3.2), 'levels')])
    expect(higher.changed).toEqual(expect.arrayContaining(['solid:l', 'section:a', 'elevation:south']))
    const shaper = await createShaper()
    shaper.update(house)
    shaper.update(higher.project, higher.changed)
    expect(extent(...shaper.all().get('l')!.pieces).z).toEqual([0, 3.2])
    const whole = done(higher.project, [set('roof', ['elevation'], given(6.1), 'levels')])
    shaper.update(whole.project, whole.changed)
    expect(extent(...shaper.all().get('l')!.pieces).z).toEqual([0, 6.1])
    expect(shaper.all().get('l')!.incomplete).toEqual([])
  })
})
