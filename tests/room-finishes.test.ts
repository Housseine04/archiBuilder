import { describe, expect, test } from 'vitest'
import type { Command, Id, Project } from '../src/core'
import { sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import { SKIN } from '../src/shapes/display'
import type { Piece, Shape } from '../src/shapes/types'
import { add, done, given, set, unknown } from './core-sample'
import { at, box, element, extent, isClosed, opening, path, pieces, project, shapesOf, volume, wall } from './shapes-building'

const FINISHES = { floor: 'oak', walls: 'plaster', ceiling: 'render' }

/**
 * Two rooms of 3,80 × 2,80 m between walls of 0,20 m, whose paths are 4,00 m apart, from a floor at 0,00 to the underside
 * of the next one at 2,80 m. The walls stop there.
 */
const rooms = (own: Record<string, unknown> = { finishes: FINISHES }): Command[] => [
  ...[
    wall('south', path([0, 0], [8, 0])), wall('east', path([8, 0], [8, 3])), wall('north', path([8, 3], [0, 3])),
    wall('west', path([0, 3], [0, 0])), wall('middle', path([4, 0], [4, 3])),
  ].map((command): Command => (command.do === 'add' ? { ...command, entry: { ...command.entry, top: at('above', -0.2) } } as Command : command)),
  element('slab', 'below', { outline: box(-0.1, -0.1, 8.1, 3.1), holes: [], assembly: 'deck', top: at('floor') }),
  element('slab', 'over', { storey: 'first', outline: box(-0.1, -0.1, 8.1, 3.1), holes: [], assembly: 'deck', top: at('above') }),
  element('room', 'a', { at: [2, 1.5], use: 'interior', ...own }),
  element('room', 'b', { at: [6, 1.5], use: 'interior' }),
]

const linings = (shape: Shape | undefined, finish?: Id) => pieces(shape, 'lining').filter((piece) => finish === undefined || piece.finish === finish)
/** In square metres. */
const surface = (...linings: Piece[]) => volume(...linings) / SKIN

describe('the finishes of a room', () => {
  test('cover its floor, its walls and its ceiling, and nothing of the room beside it', async () => {
    const shapes = await shapesOf(...rooms())
    const shape = shapes.get('a')!
    const [floor, walls, ceiling] = ['oak', 'plaster', 'render'].map((finish) => linings(shape, finish)) as [Piece[], Piece[], Piece[]]
    // 3.80 × 2.80 = 10.64 m², on the floor at 0.00 and under the one at 2.80 m.
    expect(surface(...floor)).toBeCloseTo(10.64, 3)
    expect(extent(...floor)).toEqual({ x: [0.1, 3.9], y: [0.1, 2.9], z: [0, 0.003] })
    expect(surface(...ceiling)).toBeCloseTo(10.64, 3)
    expect(extent(...ceiling).z).toEqual([2.797, 2.8])
    // Around it, 2 × (3.80 + 2.80) = 13.20 m, less one thickness of 3 mm in each corner, between both: 13.188 × 2.794 = 36.85 m².
    expect(surface(...walls)).toBeCloseTo(13.188 * 2.794, 2)
    expect(extent(...walls)).toEqual({ x: [0.1, 3.9], y: [0.1, 2.9], z: [0.003, 2.797] })
    expect(shape.pieces.every(isClosed)).toBe(true)
    // The room beside it has no finish of its own.
    expect(shapes.has('b')).toBe(false)
  })

  test('go around a window up to its frame', async () => {
    const shapes = await shapesOf(...rooms({ finishes: { walls: 'plaster' } }), opening('f', 'south', 'window', [1, 1.5, 0.9, 1.2]))
    // 13.188 × 2.80 m, less the window with its edges lined on 3 mm, 1.494 × 1.194 m, and more around it on half of the wall:
    // 36.926 − 1.784 + 2 × (1.50 + 1.20) × 0.10 = 35.68 m².
    expect(surface(...linings(shapes.get('a')))).toBeCloseTo(35.68, 2)
    // The middle of the wall is on its path, and the frame is there.
    expect(extent(...linings(shapes.get('a'))).y[0]).toBe(0)
  })

  test('of the floor meet in the middle of the wall under a door, without a gap', async () => {
    const shapes = await shapesOf(...rooms(), set('b', ['finishes'], { floor: 'brick' }), opening('d', 'middle', 'door', [1, 0.9, 0, 2.1]))
    const [a, b] = [linings(shapes.get('a'), 'oak'), linings(shapes.get('b'), 'brick')]
    // 10.64 m² and 0.90 × 0.10 m under the door.
    expect(surface(...a)).toBeCloseTo(10.73, 3)
    expect(surface(...b)).toBeCloseTo(10.73, 3)
    expect(extent(...a).x).toEqual([0.1, 4])
    expect(extent(...b).x).toEqual([4, 7.9])
  })

  test('of a ceiling stop around a stairwell, and what is above is the ceiling of the room only without a room there', async () => {
    const hole = set('over', ['holes'], [box(1, 1, 3, 2)])
    const roof = element('roof', 'roof', { storey: 'first', outline: box(-0.1, -0.1, 8.1, 3.1), holes: [], assembly: 'deck', slopes: {}, top: at('above', 3) })
    const ceilings = async (...more: Command[]) => linings((await shapesOf(...rooms(), hole, roof, ...more)).get('a'), 'render')
      .map((piece) => ({ area: Number(surface(piece).toFixed(3)), z: extent(piece).z[1], carrier: piece.carrier }))
    // 10.64 − 2.00 × 1.00 = 8.64 m² under the floor, and 2.00 m² under the roof.
    const [near, far] = [{ area: 8.64, z: 2.8, carrier: { storey: 'first', isRoof: false } }, { area: 2, z: 5.8, carrier: { storey: 'first', isRoof: true } }]
    expect(await ceilings()).toEqual([near, far])
    const upstairs = [
      ...([['s', [0, 0], [8, 0]], ['e', [8, 0], [8, 3]], ['n', [8, 3], [0, 3]], ['w', [0, 3], [0, 0]]] as const)
        .map(([id, from, to]) => wall(id, path(from, to), { storey: 'first', base: at('above'), top: at('above', 2.8) })),
      element('room', 'up', { storey: 'first', at: [6, 1.5], use: 'interior' }),
    ]
    expect(await ceilings(...upstairs)).toEqual([near])
  })

  test('follow a curved wall, and go around its window', async () => {
    const arc = { ...path([0, 0], [4, 0]), bulges: { 0: 1 } }
    const round = (...more: Command[]) => shapesOf(
      wall('straight', path([0, 0], [4, 0])), wall('curved', arc), element('room', 'a', { at: [2, 1], use: 'interior', finishes: { walls: 'plaster' } }), ...more,
    )
    // Half a circle of 2.00 m, whose inside face is at 1.90 m, cut 0.10 m above its centre by the face of the straight wall:
    // 1.90 × (180° − 2 × 3.017°) = 5.769 m and 2 × √(1.90² − 0.10²) = 3.795 m. 9.564 × 3.00 = 28.69 m².
    const [whole] = linings((await round()).get('a')) as [Piece]
    expect(Math.abs(surface(whole) - 28.69)).toBeLessThan(0.1)
    // The window takes 1.00 × 1.20 m on the path, 0.95 m wide on the face: −1.14 m², and around it about 4.35 × 0.10 m: +0.43 m².
    const [cut] = linings((await round(opening('f', 'curved', 'window', [2, 1, 0.9, 1.2]))).get('a')) as [Piece]
    expect(Math.abs(surface(cut) - surface(whole) + 0.71)).toBeLessThan(0.03)
    expect(isClosed(whole) && isClosed(cut)).toBe(true)
  })

  test('show nothing while the room is not closed, and take nothing away from the rest', async () => {
    const shapes = await shapesOf(...rooms(), { do: 'remove', from: 'elements', id: 'west' })
    expect(shapes.get('a')).toMatchObject({ pieces: [], incomplete: [] })
    expect(shapes.get('south')!.pieces).toHaveLength(1)
  })

  test('leave out a wall whose height is unknown', async () => {
    const shapes = await shapesOf(...rooms({ finishes: { walls: 'plaster' } }), set('west', ['top', 'offset'], unknown))
    // Without the wall of 2.80 m, and with both corners beside it: 2 × 3.80 + 2.80 − 2 × 0.003 = 10.394 m, 2.80 m high.
    expect(surface(...linings(shapes.get('a')))).toBeCloseTo(10.394 * 2.8, 1)
  })
})

describe('after a change', () => {
  /** What an update makes again, when everything is then as if all had been made at once. */
  const remade = async (before: Project, ...commands: Command[]): Promise<Id[]> => {
    const [kept, fresh] = await Promise.all([createShaper(), createShaper()])
    kept.update(before)
    const { project: next, changed } = done(before, commands)
    const result = kept.update(next, changed)
    fresh.update(next)
    expect(new Map(kept.all())).toEqual(new Map(fresh.all()))
    return [...result.keys()].sort()
  }
  const start = project(...rooms(), set('b', ['finishes'], FINISHES), opening('f', 'south', 'window', [1, 1.5, 0.9, 1.2]))

  test('of a finish, only its room is made again, and no drawing', async () => {
    const change = set('a', ['finishes', 'walls'], 'brick')
    expect(await remade(start, change)).toEqual(['a'])
    expect(done(start, [change]).changed).toEqual(['solid:a'])
  })

  test('of all the finishes of a room, its linings disappear', async () => {
    const change = set('a', ['finishes'], undefined)
    expect(await remade(start, change)).toEqual(['a'])
    expect(done(start, [change]).changed).toEqual(['solid:a'])
  })

  test('of a window, the room that it lights is made again and not the other one', async () => {
    expect(await remade(start, set('f', ['position'], given(2)))).toEqual(['a', 'f', 'south'])
  })

  test('of the floor above, both rooms are', async () => {
    expect(await remade(start, set('over', ['top'], at('above', 0.1)))).toEqual(['a', 'b', 'over'])
  })
})

test('in the sample villa every lining is a closed volume, in front of what it covers', async () => {
  const villa = sampleVilla()
  const shaper = await createShaper()
  const all = Object.values(villa.elements).filter(({ type }) => type === 'room')
  const { project: finished } = done(villa, all.map(({ id }) => set(id, ['finishes'], { floor: 'stone', walls: 'plaster', ceiling: 'render-white' })))
  shaper.update(finished)
  const made = all.map(({ id }) => shaper.all().get(id)!)
  expect(made.filter(({ pieces }) => pieces.length === 0)).toEqual([])
  expect(made.flatMap(({ id, pieces }) => (pieces.every((piece) => isClosed(piece) && volume(piece) > 0) ? [] : [id]))).toEqual([])
  // The kitchen: 4.90 × 4.40 m, and its door of 0.90 m in the wall of 0.20 m towards the hall: 21.56 + 0.09 = 21.65 m².
  const kitchen = made.find(({ id }) => id === 'ground-kitchen')!
  expect(surface(...linings(kitchen, 'stone'))).toBeCloseTo(21.65, 2)
  expect(surface(...linings(kitchen, 'render-white'))).toBeCloseTo(21.56, 2)
}, 30_000)
