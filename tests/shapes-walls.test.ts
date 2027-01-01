import { describe, expect, test } from 'vitest'
import type { Path } from '../src/core'
import { unknown } from './core-sample'
import { at, element, extent, isClosed, opening, path, pieces, shapesOf, volume, wall } from './shapes-building'

describe('the volume of a wall', () => {
  test('5,00 × 3,00 × 0,20 m with a window of 1,50 × 1,20 m', async () => {
    const shapes = await shapesOf(wall('w', path([0, 0], [5, 0])), opening('f', 'w', 'window', [1, 1.5, 0.9, 1.2]))
    const [layer] = shapes.get('w')!.pieces
    // (5.00 × 3.00 − 1.50 × 1.20) × 0.20 = 2.64 m³.
    expect(volume(layer!)).toBeCloseTo(2.64, 5)
    expect(isClosed(layer!)).toBe(true)
    // The path is the middle of the wall.
    expect(extent(layer!)).toEqual({ x: [0, 5], y: [-0.1, 0.1], z: [0, 3] })
  })

  test('two walls that form a corner share it', async () => {
    const shapes = await shapesOf(wall('a', path([0, 0], [4, 0])), wall('b', path([4, 0], [4, 3])))
    const both = [...shapes.values()].flatMap((shape) => shape.pieces)
    // On centre lines, the corner adds outside what it takes inside: (4.00 + 3.00) × 0.20 × 3.00 = 4.20 m³.
    expect(volume(...both)).toBeCloseTo(4.2, 5)
    // The outside of the corner is filled: 0.10 m past the centre lines.
    expect(extent(...both)).toEqual({ x: [0, 4.1], y: [-0.1, 3], z: [0, 3] })
  })

  test('a partition stops at the face of the wall that it meets', async () => {
    const shapes = await shapesOf(wall('long', path([0, 0], [6, 0])), wall('short', path([3, 0], [3, 2])))
    // From the face at 0.10 m to 2.00 m: 1.90 × 0.20 × 3.00 = 1.14 m³.
    expect(volume(...shapes.get('short')!.pieces)).toBeCloseTo(1.14, 5)
  })

  test('an oblique wall has the same volume as a straight one, with its window', async () => {
    // From (1, 1) to (4, 5): √(3² + 4²) = 5.00 m.
    const shapes = await shapesOf(wall('w', path([1, 1], [4, 5])), opening('f', 'w', 'window', [1, 1.5, 0.9, 1.2]))
    expect(volume(...shapes.get('w')!.pieces)).toBeCloseTo(2.64, 5)
    expect(shapes.get('w')!.pieces.every(isClosed)).toBe(true)
  })

  test('a curved wall is as long as its middle line, with its window and its frame', async () => {
    // A quarter of a circle of radius 4.00 m: tan(90° / 4) = 0.4142.
    const curve: Path = { points: [[4, 0], [0, 4]], bulges: { 0: -Math.tan(Math.PI / 8) } }
    const shapes = await shapesOf(wall('w', curve), opening('f', 'w', 'glazed', [2, 1.5, 0, 2.2], { panels: 3 }))
    const [layer] = shapes.get('w')!.pieces
    // (π/2 × 4.00 × 3.00 − 1.50 × 2.20) × 0.20 = 3.110 m³. The curve is drawn with short straight parts.
    expect(volume(layer!)).toBeCloseTo((Math.PI * 2 * 3 - 1.5 * 2.2) * 0.2, 3)
    expect([layer!, ...shapes.get('f')!.pieces].every(isClosed)).toBe(true)
    // The frame follows the curve: seen from the centre, it stays within the wall.
    const [frame] = pieces(shapes.get('f'), 'frame')
    for (let i = 0; i < frame!.positions.length; i += 3) {
      const radius = Math.hypot(frame!.positions[i]!, frame!.positions[i + 1]!)
      expect(Math.abs(radius - 4)).toBeLessThan(0.1)
    }
  })

  test('each layer is a volume, and the cavity stays empty', async () => {
    const shapes = await shapesOf(wall('w', path([0, 0], [5, 0]), { assembly: 'facade', line: 'left', external: true }))
    const layers = pieces(shapes.get('w'), 'layer')
    // 5.00 × 3.00 = 15.00 m², times 0.02, 0.18, 0.12 and 0.10 m.
    expect(layers.map((layer) => [layer.layer, Number(volume(layer).toFixed(4))])).toEqual([['finish', 0.3], ['structure', 2.7], ['insulation', 1.8], ['finish', 1.5]])
    // The inside face is on the path. The facing is from 0.35 to 0.45 m outside it.
    expect(extent(layers[3]!).y).toEqual([-0.45, -0.35])
  })

  test('a free opening, a door and overlapping openings cut the wall once', async () => {
    const shapes = await shapesOf(
      wall('w', path([0, 0], [8, 0])),
      opening('passage', 'w', 'void', [0.5, 2, 0, 3]), opening('door', 'w', 'door', [3, 0.9, 0, 2.1]),
      opening('low', 'w', 'window', [5, 1, 1, 1]), opening('high', 'w', 'window', [5.5, 1, 1.5, 1]),
    )
    // 24.00 − 2.00 × 3.00 − 0.90 × 2.10 − (1.00 + 1.00 − 0.50 × 0.50) = 14.36 m², times 0.20 m.
    expect(volume(...shapes.get('w')!.pieces)).toBeCloseTo(14.36 * 0.2, 5)
    expect(shapes.get('w')!.pieces.every(isClosed)).toBe(true)
    expect(shapes.get('passage')).toMatchObject({ pieces: [], incomplete: [] })
  })
})

describe('the finish of a wall', () => {
  const finishes = async (...commands: Parameters<typeof shapesOf>) =>
    Object.fromEntries([...await shapesOf(...commands)].filter(([, { type }]) => type === 'wall').map(([id, shape]) => [id, pieces(shape, 'layer').map(({ finish }) => finish)]))
  const facade = { assembly: 'facade', external: true, finish: 'render' }
  const corners = [[0, 0], [6, 0], [6, 4], [0, 4]] as const

  test('is on the outside of a façade, whichever way it was drawn', async () => {
    const found = await finishes(
      wall('south', path(corners[0], corners[1]), { ...facade, line: 'left' }), wall('east', path(corners[1], corners[2]), { ...facade, line: 'left' }),
      wall('north', path(corners[2], corners[3]), { ...facade, line: 'left' }),
      // Drawn the other way round, so that its first layer is outside.
      wall('west', path(corners[0], corners[3]), { ...facade, line: 'right' }),
    )
    // Plaster inside, and the bare block and insulation between them.
    expect(found).toEqual({
      south: ['plaster', null, null, 'render'], east: ['plaster', null, null, 'render'], north: ['plaster', null, null, 'render'],
      west: ['render', null, null, 'brick'],
    })
  })

  test('is on both faces of an internal wall and of a parapet around a terrace', async () => {
    const parapet = corners.map((from, i) => wall(`p${i}`, path(from, corners[(i + 1) % 4]!), { ...facade, line: 'left' }))
    const found = await finishes(...parapet, element('room', 'terrace', { at: [3, 2], use: 'terrace' }), wall('inside', path([10, 0], [14, 0]), { assembly: 'facade', finish: 'render' }))
    expect(found).toEqual({
      p0: ['render', null, null, 'render'], p1: ['render', null, null, 'render'], p2: ['render', null, null, 'render'], p3: ['render', null, null, 'render'],
      inside: ['render', null, null, 'render'],
    })
  })
})

describe('what is unknown is never invented', () => {
  test('a wall without a height is its flat outline, with the reason', async () => {
    const shapes = await shapesOf(
      wall('w', path([0, 0], [5, 0]), { name: 'Façade sud', top: at('above', unknown) }), opening('f', 'w', 'window', [1, 1.5, 0.9, 1.2], { name: 'F1' }),
    )
    const shape = shapes.get('w')!
    expect(shape.pieces).toEqual([])
    expect(shape.outline?.z).toBe(0)
    expect(shape.outline?.polygon.outer).toHaveLength(4)
    expect(shape.incomplete).toEqual(["Le mur « Façade sud » n'a pas encore de volume : il manque le décalage de son haut."])
    expect(shapes.get('f')).toMatchObject({
      pieces: [], outline: { z: 0.9 }, incomplete: ["La fenêtre « F1 » n'a pas encore de volume : le mur « Façade sud » n'en a pas."],
    })
  })

  test('a window without a height does not cut its wall, and both say so', async () => {
    const shapes = await shapesOf(wall('w', path([0, 0], [5, 0]), { name: 'Façade sud' }), opening('f', 'w', 'window', [1, 1.5, 0.9, 1.2], { name: 'F1', height: unknown }))
    expect(volume(...shapes.get('w')!.pieces)).toBeCloseTo(3, 5)
    expect(shapes.get('w')!.incomplete).toEqual(["Le mur « Façade sud » n'est pas encore percé partout : il manque la hauteur de la fenêtre « F1 »."])
    expect(shapes.get('f')).toMatchObject({ pieces: [], incomplete: ["La fenêtre « F1 » n'a pas encore de volume : il manque sa hauteur."] })
  })
})
