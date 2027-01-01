import { describe, expect, test } from 'vitest'
import type { Command, Id, Project } from '../src/core'
import { createShaper } from '../src/shapes'
import { SKIN } from '../src/shapes/display'
import type { Shape } from '../src/shapes/types'
import { add, done, set } from './core-sample'
import { at, box, gallery, house, room, shell, slab, wall } from './levels-house'
import { extent, pieces, volume } from './shapes-building'

async function shapesOf(project: Project): Promise<ReadonlyMap<Id, Shape>> {
  const shaper = await createShaper()
  shaper.update(project)
  return shaper.all()
}

const LIME = { finishes: { walls: 'lime' } }
/** In square metres. */
const lined = (shape: Shape | undefined) => volume(...pieces(shape, 'lining')) / SKIN

describe('finishes on a wall that goes through two storeys', () => {
  const upper = (id: Id, name: string, x: number, more: Record<string, unknown> = {}) => room(id, name, [x, 3], { storey: 'et', ...LIME, ...more })

  test('the room upstairs has its part of it, from its floor up', async () => {
    const shapes = await shapesOf(gallery(set('mezzanine', ['finishes'], LIME.finishes)))
    // 5 + 6 + 5 = 16 m of wall, less 3 mm in two corners, from 2,90 to 5,90.
    expect(lined(shapes.get('mezzanine'))).toBeCloseTo(15.994 * 3, 2)
    expect(extent(...pieces(shapes.get('mezzanine'), 'lining'))).toEqual({ x: [7, 12], y: [0, 6], z: [2.9, 5.9] })
  })

  test('the room below and the void share the wall at the floor between them', async () => {
    const own = set('sejour', ['finishes'], LIME.finishes)
    // Beside the mezzanine 15,994 m up to the top of its floor, and beside the void 7 + 6 + 7 = 20 m, less two corners, up to 5,90.
    expect(lined((await shapesOf(gallery(own))).get('sejour'))).toBeCloseTo(15.994 * 2.897 + 19.994 * 5.9, 1)
    const shapes = await shapesOf(gallery(own, upper('void', 'Vide', 3, { use: 'void' })))
    expect(lined(shapes.get('sejour'))).toBeCloseTo(15.994 * 2.897 + 19.994 * 2.9, 1)
    expect(lined(shapes.get('void'))).toBeCloseTo(19.994 * 3, 1)
  })
})

test('a void has no floor finish', async () => {
  const shapes = await shapesOf(house(...shell('wall'), slab('ground', box(0, 0, 12, 6), at('zero')),
    room('void', 'Vide', [3, 3], { use: 'void', finishes: { floor: 'lime' } }), room('hall', 'Hall', [3, 3], { finishes: { floor: 'lime' } })))
  expect(pieces(shapes.get('void'), 'lining')).toEqual([])
  expect(lined(shapes.get('hall'))).toBeCloseTo(72, 2)
})

test('a partition upstairs stops at the wall that comes from below, and follows it', async () => {
  const partition = wall('partition', [9, -0.1], [9, 6.1], { storey: 'et', assembly: 'thin', line: 'centre', external: false, base: at('high'), top: at('high', 3) })
  const before = gallery(partition)
  // 0,10 × 6,00 × 3,00 = 1,80 m³.
  expect(volume(...(await shapesOf(before)).get('partition')!.pieces)).toBeCloseTo(1.8, 4)
  // The south wall goes 0,20 m into the room: 5,80 m are left.
  const { project, changed } = done(before, [set('wall-south', ['path'], { points: [[0, 0.2], [12, 0.2]] })])
  expect(changed).toEqual(expect.arrayContaining(['solid:partition', 'room:mezzanine', 'plan:et']))
  const shaper = await createShaper()
  shaper.update(before)
  shaper.update(project, changed)
  expect(volume(...shaper.all().get('partition')!.pieces)).toBeCloseTo(0.1 * 5.8 * 3, 4)
})

test('an item stands on the floor under it', async () => {
  const chair = (id: Id, x: number): Command => add('elements', { id, type: 'item', storey: 'rdc', model: 'chair', at: [x, 3], rotation: 0 })
  const shapes = await shapesOf(house(...shell('wall'), slab('left', box(0, 0, 6, 6), at('zero')), slab('right', box(6, 0, 12, 6), at('zero', 1.4)), chair('low', 3), chair('high', 9)))
  expect(extent(...shapes.get('low')!.pieces).z[0]).toBe(0)
  expect(extent(...shapes.get('high')!.pieces).z[0]).toBe(1.4)
})

describe('a wall that ends at the top of the floor over it', () => {
  const upTo = (height: number) => wall('under', [3, 1], [3, 5], { assembly: 'thin', line: 'centre', external: false, base: at('zero'), top: at('zero', height) })
  const topOf = async (...more: Command[]) => extent(...pieces((await shapesOf(house(...more))).get('under'), 'layer')).z

  test('does not show in this floor, on which one walks', async () => {
    expect(await topOf(upTo(2.9), slab('deck', box(0, 0, 12, 6), at('high'), { storey: 'et' }))).toEqual([0, 2.9 - SKIN])
  })

  test('has its own top beside this floor, or higher than it', async () => {
    expect(await topOf(upTo(2.9), slab('deck', box(5, 0, 12, 6), at('high'), { storey: 'et' }))).toEqual([0, 2.9])
    expect(await topOf(upTo(3), slab('deck', box(0, 0, 12, 6), at('high'), { storey: 'et' }))).toEqual([0, 3])
  })

  test('follows when the floor is drawn after it', async () => {
    const before = house(upTo(2.9))
    const { project, changed } = done(before, [slab('deck', box(0, 0, 12, 6), at('high'), { storey: 'et' })])
    const shaper = await createShaper()
    shaper.update(before)
    shaper.update(project, changed)
    expect(extent(...pieces(shaper.all().get('under'), 'layer')).z).toEqual([0, 2.9 - SKIN])
  })
})
