import { describe, expect, test } from 'vitest'
import type { Point } from '../src/core'
import { given, unknown } from './core-sample'
import { at, box, element, extent, isClosed, opening, path, pieces, shapesOf, topAt, volume, wall } from './shapes-building'

const LINE = path([0, 0], [5, 0])
const window = (own: Record<string, unknown>) => opening('f', 'w', 'window', [1, 1.5, 0.9, 1.2], own)
const all = (shapes: Awaited<ReturnType<typeof shapesOf>>) => [...shapes.values()].flatMap((shape) => shape.pieces)

describe('the panels of an opening', () => {
  test('an upright and a bar that are placed one by one divide the glass', async () => {
    const shapes = await shapesOf(wall('w', LINE), opening('f', 'w', 'window', [1, 3, 0.5, 2.4], { mullions: [given(1)], transoms: [given(1.8)] }))
    const [glass] = pieces(shapes.get('f'), 'glass')
    // A frame of 0.05 m around and in the middle. Across: 1.00 − 0.05 − 0.025 = 0.925 m and 2.00 − 0.025 − 0.05 = 1.925 m.
    // Upwards: 1.80 − 0.05 − 0.025 = 1.725 m and 0.60 − 0.025 − 0.05 = 0.525 m. The glass is 0.024 m thick.
    expect(volume(glass!)).toBeCloseTo((0.925 + 1.925) * (1.725 + 0.525) * 0.024, 5)
    expect(all(shapes).every(isClosed)).toBe(true)
    expect(shapes.get('f')!.incomplete).toEqual([])
  })

  test('uprights placed at equal distances give the same window as equal panels', async () => {
    const one = async (own: Record<string, unknown>) => pieces((await shapesOf(wall('w', LINE), opening('f', 'w', 'window', [1, 2.45, 0.5, 2], own))).get('f'), 'glass').map((glass) => volume(glass))
    // Between the middles of the two outer parts of the frame: 2.45 − 0.05 = 2.40 m, so 1.20 m for each of two panels.
    expect((await one({ mullions: [given(0.025 + 1.2)] }))[0]).toBeCloseTo((await one({ panels: 2 }))[0]!, 6)
  })

  test('what is beside and above the leaf of a door is fixed', async () => {
    const shapes = await shapesOf(wall('w', LINE, { external: true }), opening('d', 'w', 'door', [1, 1.5, 0, 2.6], {
      leaf: { hinge: 'start', side: 'left' }, mullions: [given(1)], transoms: [given(2.1)],
    }))
    const [leaf] = pieces(shapes.get('d'), 'leaf')
    // The frame of a door is 0.045 m wide: from 1.00 + 0.045 to 2.00 − 0.0225, and up to 2.10 − 0.0225.
    expect(extent(leaf!)).toMatchObject({ x: [1.045, 1.9775], z: [0, 2.0775] })
    // Beside it, from 2.0225 to 2.455 m. Above, both panels up to 2.60 − 0.045 m.
    expect(extent(...pieces(shapes.get('d'), 'glass'))).toMatchObject({ x: [1.045, 2.455], z: [0.045, 2.555] })
  })

  test('an upright whose place is not known is asked for, and the others are there', async () => {
    const shapes = await shapesOf(wall('w', LINE), window({ mullions: [given(0.5), unknown], transoms: [given(3)] }))
    expect(shapes.get('f')!.incomplete).toEqual([
      "La fenêtre « f » n'est pas encore complète : il manque la place d'un montant.",
      "La fenêtre « f » n'a pas toutes ses traverses : l'une d'elles n'est pas entre son bas et son haut.",
    ])
    // 1.50 m, less the frame on both sides and one upright of 0.05 m. Upwards: 1.20 − 0.10 m.
    expect(volume(...pieces(shapes.get('f'), 'glass'))).toBeCloseTo((1.5 - 3 * 0.05) * 1.1 * 0.024, 5)
  })
})

describe('jambs that are not square to the wall', () => {
  const splayed = { jambs: { start: given(135), end: given(45) } }

  test('the wall is cut along them, and the frame follows them', async () => {
    const shapes = await shapesOf(wall('w', LINE, { line: 'right' }), window(splayed))
    const [layer] = pieces(shapes.get('w'), 'layer')
    // The path is the right face, where the window is 1.50 m wide. At 45°, each jamb goes 0.20 m further away at the left face:
    // 1.90 m there, 1.70 m on average.
    expect(volume(layer!)).toBeCloseTo((5 * 3 - 1.7 * 1.2) * 0.2, 5)
    expect(all(shapes).every(isClosed)).toBe(true)
    // The frame is in the middle of the wall, from 0.065 to 0.135 m from the right face: there, it ends at the jambs.
    const [frame] = pieces(shapes.get('f'), 'frame')
    expect(extent(frame!)).toMatchObject({ x: [0.865, 2.635], y: [0.065, 0.135] })
    // The glass is square, between what is free over the whole depth of the frame, 1.50 + 2 × 0.065 m, and the frame of 0.05 m.
    expect(extent(...pieces(shapes.get('f'), 'glass')).x).toEqual([0.985, 2.515])
  })

  test('jambs that meet inside the wall leave it whole, and say so', async () => {
    const shapes = await shapesOf(wall('w', LINE, { line: 'right' }), opening('f', 'w', 'window', [1, 0.3, 0.9, 1.2], { jambs: { start: given(45), end: given(135) } }))
    // 0.30 − 2 × 0.20 m is less than nothing at the left face.
    expect(volume(...pieces(shapes.get('w'), 'layer'))).toBeCloseTo(5 * 3 * 0.2, 5)
    expect(shapes.get('f')!.incomplete).toEqual(["La fenêtre « f » n'a pas encore de volume : ses tableaux se croisent dans l'épaisseur du mur."])
  })

  test('an angle that is not known is asked for, and the jamb is square in the meantime', async () => {
    const shapes = await shapesOf(wall('w', LINE), window({ jambs: { start: unknown } }))
    expect(volume(...pieces(shapes.get('w'), 'layer'))).toBeCloseTo(2.64, 5)
    expect(shapes.get('f')!.incomplete).toEqual(["La fenêtre « f » n'est pas encore complète : il manque l'angle d'un tableau."])
  })
})

test('the bottom and the top of an opening follow their levels', async () => {
  const levels = { sill: unknown, height: unknown, sillAt: at('floor', 1), headAt: at('above', -0.3) }
  const shapes = await shapesOf(wall('w', LINE, { base: at('floor', -0.2) }), window(levels))
  expect(extent(...pieces(shapes.get('f'), 'frame')).z).toEqual([1, 2.7])
  // The wall is 3.20 m high. (5.00 × 3.20 − 1.50 × 1.70) × 0.20 m.
  expect(volume(...pieces(shapes.get('w'), 'layer'))).toBeCloseTo((16 - 2.55) * 0.2, 5)
  expect([...shapes.values()].flatMap(({ incomplete }) => incomplete)).toEqual([])
})

describe('the sill of an opening', () => {
  const ledge = { side: 'right', out: given(0.04), thickness: given(0.05), beside: given(0.03), finish: 'steel' }

  test('it comes out of the wall, goes past the jambs and takes its place in the wall', async () => {
    const shapes = await shapesOf(wall('w', LINE), window({ ledge }))
    const [frame, sill] = pieces(shapes.get('f'), 'frame')
    expect(sill!.finish).toBe('steel')
    expect(extent(frame!).z[0]).toBe(0.9)
    // From the face at 0.10 m, 0.04 m outwards, and up to the frame, 0.035 m from the middle of the wall.
    expect(extent(sill!)).toEqual({ x: [0.97, 2.53], y: [-0.14, -0.035], z: [0.85, 0.9] })
    // Outside (1.50 + 2 × 0.03) × 0.04 × 0.05, in the wall 1.50 × (0.10 − 0.035) × 0.05.
    expect(volume(sill!)).toBeCloseTo(0.00312 + 0.004875, 6)
    expect(volume(...pieces(shapes.get('w'), 'layer'))).toBeCloseTo(2.64 - 0.004875, 6)
    expect(all(shapes).every(isClosed)).toBe(true)
  })

  test('without the size of what comes out, only what is in the wall is there', async () => {
    const shapes = await shapesOf(wall('w', LINE), window({ ledge: { ...ledge, out: unknown } }))
    expect(extent(pieces(shapes.get('f'), 'frame')[1]!)).toMatchObject({ x: [1, 2.5], y: [-0.1, -0.035] })
    expect(shapes.get('f')!.incomplete).toEqual(["La fenêtre « f » n'est pas encore complète : il manque la saillie de son appui."])
  })
})

describe('the top of a wall', () => {
  /** A parapet of 1.20 m: 0.45 m of façade up to 0.90 m, then 0.20 m of concrete, and a cap of 0.05 m. */
  const parapet = {
    assembly: 'facade', line: 'left', external: true, top: at('floor', 1.2),
    upper: { from: at('floor', 0.9), assembly: 'plain', flush: 'right' },
    cap: { thickness: given(0.05), left: given(0.02), right: given(0.03), finish: 'steel' },
  }

  test('a thinner part and a cap, one on top of the other', async () => {
    const shapes = await shapesOf(wall('w', LINE, parapet))
    const layers = pieces(shapes.get('w'), 'layer')
    // The layers of the façade without its cavity: 0.42 m. The part above goes up to 1.20 − 0.05 m.
    expect(volume(...layers.slice(0, 4))).toBeCloseTo(5 * 0.9 * 0.42, 5)
    expect(extent(layers[4]!)).toEqual({ x: [0, 5], y: [-0.45, -0.25], z: [0.9, 1.15] })
    const cap = layers[5]
    expect(extent(cap!)).toEqual({ x: [0, 5], y: [-0.48, -0.23], z: [1.15, 1.2] })
    expect(cap!.finish).toBe('steel')
    expect(shapes.get('w')!.incomplete).toEqual([])
  })

  test('at a corner, the thinner parts and the caps meet', async () => {
    const shapes = await shapesOf(wall('a', path([0, 0], [5, 0]), parapet), wall('b', path([5, 0], [5, 4]), parapet))
    /** The four layers of the façade come first, then the part above, then the cap. */
    const volumeOf = (id: string, i: number) => volume(pieces(shapes.get(id), 'layer')[i]!)
    // The path is the inside face, 5.00 + 4.00 m. The part above is from 0.25 to 0.45 m outside it, 0.35 m in the middle, which adds
    // 0.35 m to both walls: 9.70 × 0.20 × 0.25 m.
    expect(volumeOf('a', 4) + volumeOf('b', 4)).toBeCloseTo(9.7 * 0.2 * 0.25, 5)
    // The cap is from 0.23 to 0.48 m, 0.355 m in the middle: 9.71 × 0.25 × 0.05 m.
    expect(volumeOf('a', 5) + volumeOf('b', 5)).toBeCloseTo(9.71 * 0.25 * 0.05, 5)
    expect(all(shapes).every(isClosed)).toBe(true)
  })

  test('a passage through the parapet goes through its three parts', async () => {
    const shapes = await shapesOf(wall('w', LINE, parapet), opening('v', 'w', 'void', [1, 1, 0.5, 0.7]))
    // 1.00 m less in each part: 0.40 m high below, 0.25 m above.
    const layers = pieces(shapes.get('w'), 'layer')
    expect(volume(...layers.slice(0, 4))).toBeCloseTo((5 * 0.9 - 0.4) * 0.42, 5)
    expect(volume(layers[4]!)).toBeCloseTo(4 * 0.25 * 0.2, 5)
    expect(volume(layers[5]!)).toBeCloseTo(4 * 0.05 * 0.25, 5)
  })

  test('while the thickness of the cap is not known, the wall goes up to its top', async () => {
    const shapes = await shapesOf(wall('w', LINE, { ...parapet, upper: undefined, cap: { thickness: unknown } }))
    expect(extent(...pieces(shapes.get('w'), 'layer')).z).toEqual([0, 1.2])
    expect(shapes.get('w')!.incomplete).toEqual(["Le mur « w » n'est pas encore complet en haut : il manque l'épaisseur de sa couvertine."])
  })
})

describe('floors and foundations', () => {
  const deck = { outline: box(0, 0, 4, 3), assembly: 'deck', top: at('above') }

  test('the edge of a floor takes its finish, and the floor keeps its size', async () => {
    const shapes = await shapesOf(element('slab', 's', { ...deck, holes: [box(1, 1, 2, 2)], edge: 'brick' }))
    const layers = pieces(shapes.get('s'), 'layer')
    // (4.00 × 3.00 − 1.00 × 1.00) × 0.20 m.
    expect(volume(...layers)).toBeCloseTo(2.2, 5)
    const edges = layers.filter(({ finish }) => finish === 'brick')
    expect(extent(...edges)).toEqual({ x: [0, 4], y: [0, 3], z: [2.8, 3] })
    // Everything that is seen from the outside is brick: the rest stays 3 mm behind. The edge of the hole keeps its layers.
    const rest = layers.filter(({ finish }) => finish !== 'brick')
    expect(extent(...rest)).toMatchObject({ x: [0.003, 3.997], y: [0.003, 2.997] })
    expect(layers.every(isClosed)).toBe(true)
  })

  test('a duct is open from one floor to the other', async () => {
    const duct = box(1, 1, 1.6, 1.4)
    const shapes = await shapesOf(
      element('slab', 'low', { ...deck, top: at('floor'), holes: [duct] }), element('slab', 'high', { ...deck, holes: [duct] }),
    )
    const standing = ([x, y]: Point) => ['low', 'high'].map((id) => Math.max(-Infinity, ...shapes.get(id)!.pieces.flatMap((piece) => topAt(piece, [x, y]) ?? [])))
    expect(standing([1.3, 1.2])).toEqual([-Infinity, -Infinity])
    expect(standing([1.8, 1.2])).toEqual([0, 3])
  })

  test('a foundation around an opening, whose end is not known', async () => {
    const shapes = await shapesOf(element('footing', 'raft', { outline: box(0, 0, 4, 3), holes: [box(1, 1, 2, 2)], top: at('floor'), depth: given(0.4), extent: 'unknown' }))
    // (12.00 − 1.00) × 0.40 m.
    expect(volume(...shapes.get('raft')!.pieces)).toBeCloseTo(4.4, 5)
    expect(shapes.get('raft')!.incomplete).toEqual(["La fondation « raft » continue peut-être plus loin : on ne sait pas où elle s'arrête."])
  })
})
