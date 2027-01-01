import { describe, expect, test } from 'vitest'
import { elevationDrawing, sectionDrawing } from '../src/draw'
import type { Command, Id } from '../src/core'
import { sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import { SKIN } from '../src/shapes/display'
import type { Shape } from '../src/shapes/types'
import { done, given, set } from './core-sample'
import { at, box, element, extent, isClosed, opening, path, pieces, project, shapesOf, volume, wall } from './shapes-building'

/** A façade of 0,45 m in five layers, one of them an empty cavity, 5,00 m long and 3,00 m high. */
const facade = { assembly: 'facade', line: 'left', external: true }
const south = wall('w', path([0, 0], [5, 0]), facade)

const copings = (shape: Shape | undefined) => pieces(shape, 'lining')
/** In square metres. */
const surface = (shape: Shape | undefined) => volume(...copings(shape)) / SKIN

describe('the top of a wall in the open air', () => {
  test('is one closed surface without a finish, above the layers and the cavity', async () => {
    const shape = (await shapesOf(south)).get('w')
    // 5.00 × 0.45 = 2.25 m².
    expect(surface(shape)).toBeCloseTo(2.25, 3)
    expect(copings(shape)).toMatchObject([{ finish: null }])
    expect(copings(shape).every(isClosed)).toBe(true)
    expect(extent(...copings(shape))).toEqual({ x: [0, 5], y: [-0.45, 0], z: [3, 3.003] })
    // The layers keep their own height.
    expect(extent(...pieces(shape, 'layer')).z).toEqual([0, 3])
  })

  test('needs nothing when the wall has one layer', async () => {
    expect(copings((await shapesOf(wall('w', path([0, 0], [5, 0])))).get('w'))).toEqual([])
  })

  test('is left alone under what stands on it', async () => {
    const above = (id: Id, from: number): Command => wall(id, path([from, 0], [5, 0]), { ...facade, storey: 'first', base: at('above'), top: at('above', 3) })
    const under = async (...more: Command[]) => surface((await shapesOf(south, ...more)).get('w'))
    expect(await under(above('up', 0))).toBe(0)
    // The wall above begins at 2.00 m: 2.00 × 0.45 = 0.90 m².
    expect(await under(above('up', 2))).toBeCloseTo(0.9, 2)
    // A floor of 0.20 m whose top is at 3.10 m lies on the inner 0.20 m of the wall: 5.00 × 0.25 = 1.25 m².
    expect(await under(element('slab', 'floor', { outline: box(0, -0.2, 5, 4), holes: [], assembly: 'deck', top: at('above', 0.1) }))).toBeCloseTo(1.25, 2)
  })

  test('is open where an opening goes up to it', async () => {
    const shapes = await shapesOf(south, opening('gap', 'w', 'void', [1, 2, 0, 3]))
    // (5.00 − 2.00) × 0.45 = 1.35 m².
    expect(surface(shapes.get('w'))).toBeCloseTo(1.35, 3)
  })

  test('is closed again when what stood on it is taken away, and only this wall is made again', async () => {
    const shaper = await createShaper()
    const before = project(south, wall('other', path([10, 0], [12, 0]), facade), wall('up', path([0, 0], [5, 0]), { ...facade, storey: 'first', base: at('above'), top: at('above', 3) }))
    shaper.update(before)
    const { project: after, changed } = done(before, [{ do: 'remove', from: 'elements', id: 'up' }])
    expect([...shaper.update(after, changed).keys()].sort()).toEqual(['up', 'w'])
    expect(surface(shaper.all().get('w'))).toBeCloseTo(2.25, 3)
  })

  test('follows a parapet that becomes higher', async () => {
    const shaper = await createShaper()
    const before = project(south)
    shaper.update(before)
    const { project: after, changed } = done(before, [set('w', ['top', 'offset'], given(0.5))])
    shaper.update(after, changed)
    expect(extent(...copings(shaper.all().get('w'))).z).toEqual([3.5, 3.503])
  })
})

test('the drawings are the same with and without the linings', async () => {
  const villa = sampleVilla()
  const rooms = Object.values(villa.elements).filter(({ type }) => type === 'room')
  const { project: finished } = done(villa, rooms.map(({ id }) => set(id, ['finishes'], { floor: 'stone', walls: 'brick-red', ceiling: 'render-white' })))
  const shaper = await createShaper()
  shaper.update(finished)
  const bare = new Map([...shaper.all()].map(([id, shape]) => [id, { ...shape, pieces: shape.pieces.filter(({ role }) => role !== 'lining') }]))
  expect([...shaper.all().values()].flatMap((shape) => copings(shape)).length).toBeGreaterThan(rooms.length)
  expect(sectionDrawing(finished, 'A', shaper.all())).toEqual(sectionDrawing(finished, 'A', bare))
  expect(elevationDrawing(finished, 'south', shaper.all())).toEqual(elevationDrawing(finished, 'south', bare))
}, 60_000)
