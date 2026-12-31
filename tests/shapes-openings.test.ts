import { describe, expect, test } from 'vitest'
import { DOOR, FRAME } from '../src/shapes/display'
import { extent, isClosed, opening, path, pieces, shapesOf, volume, wall } from './shapes-building'

const straight = wall('w', path([0, 0], [6, 0]))

describe('a window', () => {
  test('has a frame as large as its opening, and equal panels of glass between its uprights', async () => {
    const shapes = await shapesOf(straight, opening('f', 'w', 'window', [1, 2, 0.9, 1.2], { panels: 2, finish: 'steel' }))
    const shape = shapes.get('f')!
    const [[frame], [glass]] = [pieces(shape, 'frame'), pieces(shape, 'glass')]
    expect(extent(frame!)).toMatchObject({ x: [1, 3], z: [0.9, 2.1] })
    expect(frame!.finish).toBe('steel')
    // Glass without a finish of its own: 2.00 m less three uprights, by 1.20 m less two rails.
    expect(glass!.finish).toBeNull()
    expect(volume(glass!) / FRAME.glass).toBeCloseTo((2 - 3 * FRAME.width) * (1.2 - 2 * FRAME.width), 4)
    expect(shape.pieces.every(isClosed)).toBe(true)
  })

  test('hides the insulation and the cavity in the opening of a façade', async () => {
    const shapes = await shapesOf(wall('w', path([0, 0], [6, 0]), { assembly: 'facade', line: 'left', external: true }), opening('f', 'w', 'window', [1, 1.5, 0.9, 1.2]))
    // They are from 0.20 to 0.35 m behind the inside face.
    expect(extent(...pieces(shapes.get('f'), 'frame')).y).toEqual([-0.35, -0.2])
  })

  test('goes around a corner of its wall in one piece', async () => {
    // 1.00 m on each side of the corner.
    const shapes = await shapesOf(wall('w', path([0, 0], [4, 0], [4, 3])), opening('b', 'w', 'glazed', [3, 2, 0, 2.4], { panels: 2 }))
    const shape = shapes.get('b')!
    const half = FRAME.depth / 2
    expect(extent(...pieces(shape, 'frame'))).toEqual({ x: [3, 4 + half], y: [-half, 1], z: [0, 2.4] })
    expect(shape.pieces.every(isClosed)).toBe(true)
    // (4.00 + 3.00) × 3.00 − 2.00 × 2.40 = 16.20 m², times 0.20 m.
    expect(volume(...shapes.get('w')!.pieces)).toBeCloseTo(3.24, 5)
  })
})

describe('a door', () => {
  const doorOf = async (own: Record<string, unknown>) => (await shapesOf(straight, opening('p', 'w', 'door', [2, 1, 0, 2.1], own))).get('p')!

  test('has a closed leaf of its own, down to the floor, near the side towards which it opens', async () => {
    const door = await doorOf({ leaf: { hinge: 'start', side: 'left' }, finish: 'oak' })
    const [leaf] = pieces(door, 'leaf')
    expect(extent(leaf!)).toMatchObject({ x: [2 + DOOR.frame, 3 - DOOR.frame], z: [0, 2.1 - DOOR.frame] })
    expect(leaf!.finish).toBe('oak')
    // The left of a wall drawn towards +x is towards +y.
    expect(extent(leaf!).y[0]).toBeGreaterThan(0)
    // The frame goes around the leaf, not under it.
    expect(extent(...pieces(door, 'frame'))).toMatchObject({ x: [2, 3], z: [0, 2.1] })
    expect(door.pieces.every(isClosed)).toBe(true)
  })

  test('has its handle on the side that opens', async () => {
    const handleOf = async (hinge: 'start' | 'end') => extent((await doorOf({ leaf: { hinge, side: 'left' } })).pieces.at(-1)!).x
    expect((await handleOf('start'))[0]).toBeGreaterThan(2.5)
    expect((await handleOf('end'))[1]).toBeLessThan(2.5)
  })

  test('can have two leaves, and be of glass', async () => {
    const double = pieces(await doorOf({ leaf: { hinge: 'start', side: 'right', double: true }, finish: 'glass' }), 'leaf')
    const leaves = double.filter(({ finish }) => finish === 'glass')
    expect(leaves).toHaveLength(2)
    expect(extent(leaves[0]!).x[1]).toBeLessThan(2.5)
    expect(extent(leaves[1]!).x[0]).toBeGreaterThan(2.5)
  })
})

// The wall is 6.00 m long and 3.00 m high.
test.each([
  ['above the wall', [2, 1, 9, 1.2]],
  ['through the top of the wall', [2, 1, 2, 1.2]],
  ['under the wall', [2, 1, -0.5, 1.2]],
  ['through the end of the wall', [5.5, 1, 0.9, 1.2]],
] as const)('an opening %s has no volume and does not cut the wall', async (_, place) => {
  const shapes = await shapesOf(straight, opening('f', 'w', 'window', [...place], { name: 'F1' }))
  expect(shapes.get('f')).toMatchObject({ pieces: [], incomplete: ["La fenêtre « F1 » n'a pas encore de volume : elle dépasse de son mur."] })
  const wall = shapes.get('w')!
  expect(volume(...wall.pieces)).toBeCloseTo(volume(...(await shapesOf(straight)).get('w')!.pieces), 6)
  expect(wall.incomplete).toEqual([expect.stringMatching(/n'est pas percé pour ce qui en dépasse : la fenêtre « F1 »\.$/)])
})

test('an opening may touch the top, the bottom and the ends of its wall', async () => {
  const shapes = await shapesOf(straight, opening('f', 'w', 'window', [0, 6, 0, 3]))
  expect(shapes.get('f')!.incomplete).toEqual([])
})

test('an opening outside its wall says so', async () => {
  const shapes = await shapesOf(straight, opening('f', 'w', 'window', [7, 1, 0.9, 1.2], { name: 'F1' }))
  expect(shapes.get('f')).toMatchObject({ pieces: [], incomplete: ["La fenêtre « F1 » n'a pas encore de volume : elle est en dehors de son mur."] })
})
