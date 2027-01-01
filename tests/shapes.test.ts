import loadManifold from 'manifold-3d'
import { describe, expect, test, vi } from 'vitest'
import type { Command, Id, Project } from '../src/core'
import { modelOf } from '../src/library'
import { incompleteVilla, sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import type { Piece, Shape } from '../src/shapes/types'
import { done, given, set, unknown } from './core-sample'
import { at, box, element, extent, isClosed, opening, path, pieces, project, shapesOf, topAt, triangles, volume, wall } from './shapes-building'
import { cpuTime } from './cpu-time'

const villa = sampleVilla()
const shaper = await createShaper()
shaper.update(villa)
const shapes = new Map(shaper.all())
const volumeOf = (id: Id, of: (piece: Piece) => boolean = () => true) => volume(...shapes.get(id)!.pieces.filter(of))

describe('the whole villa', () => {
  test('every piece is a closed volume, and nothing is missing', () => {
    const wrong = [...shapes.values()].flatMap(({ id, pieces, incomplete }) =>
      [...incomplete, ...pieces.flatMap((piece) => (isClosed(piece) && volume(piece) > 0 ? [] : [`${id} ${piece.role}`]))])
    expect(wrong).toEqual([])
    const elements = Object.values(villa.elements).filter(({ type }) => type !== 'room')
    expect(new Set(shapes.keys())).toEqual(new Set(elements.map(({ id }) => id)))
  })

  test('its volumes are those of its plans', () => {
    // Facing of the west façade, 0.10 m thick: 11.00 m inside and 0.40 m more at each end on its middle, 3.20 m high,
    // less windows of 1.40 × 1.40, 0.50 × 0.70 and 1.50 × 1.40 m. (37.76 − 1.96 − 0.35 − 2.10) × 0.10 = 3.335 m³.
    expect(volumeOf('ground-west', ({ finish }) => finish === 'brick-anthracite')).toBeCloseTo(3.335, 4)
    // 14.90 × 11.90 m less two corners, 3.225 × 4.30 / 2 and 1.725 × 2.30 / 2: 168.3925 m², 0.30 m thick.
    expect(volumeOf('ground-floor')).toBeCloseTo(50.5178, 3)
    // 15.20 × 12.20 m less 3.30 × 4.40 / 2 and 1.80 × 2.40 / 2: 176.02 m², 0.35 m thick.
    expect(volumeOf('raft')).toBeCloseTo(61.607, 3)
    // 1.60 × 1.90 m, from 0.00 to 9.40 − 0.40 m.
    expect(volumeOf('lift')).toBeCloseTo(27.36, 3)
  })

  test('no two parts of the building are in the same place', async () => {
    const library = await loadManifold()
    library.setup()
    const { Manifold, Mesh } = library
    const solids = [...shapes.values()].filter(({ type }) => type !== 'item').flatMap(({ id, pieces }) => pieces.filter(({ role }) => role !== 'lining').map(({ positions, indices }) => {
      const solid = new Manifold(new Mesh({ numProp: 3, vertProperties: positions, triVerts: indices }))
      return { id, solid, bounds: solid.boundingBox() }
    }))
    const near = (a: typeof solids[number], b: typeof solids[number]) =>
      [0, 1, 2].every((axis) => a.bounds.min[axis]! < b.bounds.max[axis]! && b.bounds.min[axis]! < a.bounds.max[axis]!)
    const shared = solids.flatMap((a, i) => solids.slice(i + 1).filter((b) => near(a, b)).flatMap((b) => {
      const common = Manifold.intersection(a.solid, b.solid).volume()
      return common > 1e-5 ? [`${a.id} ${b.id} ${common}`] : []
    }))
    // Among others: the stairs go through no wall, and the façades share no corner.
    expect(shared).toEqual([])
  }, 30_000)

  test('the stair has 18 risers of 3,20 / 18 = 0,178 m', () => {
    const [stair] = shapes.get('ground-stair')!.pieces
    // Goings of 0.28 m along x = 5.70 m, from y = 8.67 m.
    const heights = [0, 1, 2, 3, 4, 5].map((i) => topAt(stair!, [5.7, 8.67 + 0.28 * (i + 0.5)])!)
    heights.forEach((height, i) => expect(height).toBeCloseTo(((i + 1) * 3.2) / 18, 5))
    // Its last tread is one riser below the floor: 3.20 − 0.178 = 3.022 m.
    expect(extent(stair!)).toEqual({ x: [5.1, 7.6], y: [8.67, 11], z: [0, 3.0222] })
  })

  test('stays light enough for a tablet', () => {
    expect(triangles(...[...shapes.values()].filter(({ type }) => type !== 'item').flatMap(({ pieces }) => pieces))).toBeLessThan(20_000)
  })

  test('without the height of its last level, only what depends on it has no volume', async () => {
    const unfinished = await createShaper()
    unfinished.update(incompleteVilla())
    const reasonsOf = (id: Id) => unfinished.all().get(id)!.incomplete
    expect(reasonsOf('second-south')).toEqual([expect.stringMatching(/^Le mur « .* » n'a pas encore de volume : il manque la hauteur du niveau « Toiture »\.$/)])
    expect(unfinished.all().get('second-south')).toMatchObject({ pieces: [], outline: { z: 6.3 } })
    expect(unfinished.all().get('roof')).toMatchObject({ pieces: [], outline: { z: null } })
    expect(reasonsOf('first-south')).toEqual([])
    expect(volume(...unfinished.all().get('first-south')!.pieces)).toBeCloseTo(volumeOf('first-south'), 5)
  })
})

describe('furniture', () => {
  const chair = (id: Id, own: Record<string, unknown> = {}) => element('item', id, { model: 'chair', at: [2, 3], rotation: 0, ...own })

  test('stands on the floor of its storey, turned and resized', async () => {
    const [width, depth, height] = modelOf('chair')!.size
    const items = await shapesOf(chair('plain'), chair('turned', { rotation: 90 }), chair('large', { scale: [2, 1, 1] }), chair('upstairs', { storey: 'first' }))
    const { x, y, z } = extent(...items.get('plain')!.pieces)
    // Centred on its place.
    for (const [found, wanted] of [[x[0], 2 - width / 2], [x[1], 2 + width / 2], [y[0], 3 - depth / 2], [y[1], 3 + depth / 2], [z[1], height]] as const) {
      expect(Math.abs(found - wanted)).toBeLessThan(0.02)
    }
    expect(z[0]).toBe(0)
    // A quarter turn anticlockwise: what was behind, towards +y, is now towards −x.
    const backOf = (id: Id, axis: 0 | 1) => {
      const high = items.get(id)!.pieces.flatMap(({ positions }) => Array.from(positions).filter((_, i) => i % 3 === axis && positions[i - axis + 2]! > height * 0.9))
      return high.reduce((total, value) => total + value, 0) / high.length
    }
    expect(backOf('plain', 1)).toBeGreaterThan(3.1)
    expect(backOf('turned', 0)).toBeLessThan(1.9)
    const large = extent(...items.get('large')!.pieces)
    expect(large.x[1] - large.x[0]).toBeCloseTo(2 * (x[1] - x[0]), 3)
    expect(extent(...items.get('upstairs')!.pieces).z[0]).toBe(3)
  })

  test('takes the colour chosen by the architect where the model allows it', async () => {
    const items = await shapesOf(chair('own'), chair('red', { colour: '#aa0000' }))
    const colours = (id: Id) => items.get(id)!.pieces.map(({ colour }) => colour)
    expect(colours('red')).toContain('#aa0000')
    expect(colours('red')).not.toEqual(colours('own'))
    expect(colours('red')).toHaveLength(colours('own').length)
  })

  test('of an unknown model says so', async () => {
    const [shape] = (await shapesOf(chair('x', { model: 'spaceship' }))).values()
    expect(shape).toMatchObject({ pieces: [], incomplete: [expect.stringContaining("le modèle « spaceship » n'existe pas dans la bibliothèque")] })
  })
})

describe('after a change', () => {
  const start = () => project(
    wall('south', path([0, 0], [6, 0]), { assembly: 'facade', line: 'left', external: true, finish: 'render' }),
    wall('east', path([6, 0], [6, 4]), { assembly: 'facade', line: 'left', external: true, finish: 'render' }),
    wall('north', path([6, 4], [0, 4]), { assembly: 'facade', line: 'left', external: true, finish: 'render' }),
    wall('west', path([0, 4], [0, 0]), { assembly: 'facade', line: 'left', external: true, finish: 'render' }),
    opening('f1', 'south', 'window', [1, 1.5, 0.9, 1.2]), opening('f2', 'south', 'window', [4, 1, 0.9, 1.2]),
    element('slab', 'floor', { outline: box(0, 0, 6, 4), holes: [], assembly: 'deck', top: at('floor') }),
  )
  /** What an update gives after commands, and whether every shape is then as if all had been made again. */
  const updated = async (commands: Command[]): Promise<Map<Id, Shape | null>> => {
    const [kept, fresh] = await Promise.all([createShaper(), createShaper()])
    const before = start()
    kept.update(before)
    const { project: next, changed } = done(before, commands)
    const result = kept.update(next, changed)
    fresh.update(next)
    expect(new Map(kept.all())).toEqual(new Map(fresh.all()))
    for (const [id, shape] of result) expect(kept.all().get(id) ?? null).toBe(shape)
    return result
  }

  test('of a window, only its wall and the windows of this wall are made again', async () => {
    const result = await updated([set('f1', ['width'], given(2))])
    expect([...result.keys()].sort()).toEqual(['f1', 'f2', 'south'])
    // On its middle, 0.40 m outside the path, the facing is 6.00 + 2 × 0.40 = 6.80 m long:
    // 6.80 × 3.00 − 2.00 × 1.20 − 1.00 × 1.20 = 16.80 m², 0.10 m thick.
    expect(volume(pieces(result.get('south')!, 'layer').at(-1)!)).toBeCloseTo(1.68, 5)
  })

  test('a deleted window gives null, and its wall is whole again', async () => {
    const result = await updated([{ do: 'remove', from: 'elements', id: 'f1' }])
    expect(result.get('f1')).toBeNull()
    // 6.80 × 3.00 − 1.00 × 1.20 = 19.20 m² of 0.10 m.
    expect(volume(pieces(result.get('south')!, 'layer').at(-1)!)).toBeCloseTo(1.92, 5)
  })

  test('an added pillar is the only new shape', async () => {
    const result = await updated([element('pillar', 'p', { outline: box(1, 1, 1.3, 1.3), base: at('floor'), top: at('above') })])
    expect([...result.keys()]).toEqual(['p'])
  })

  test('a room that becomes a terrace puts the finish on the inside faces as well', async () => {
    const result = await updated([element('room', 'r', { at: [3, 2], use: 'terrace' })])
    expect(result.get('south')!.pieces[0]!.finish).toBe('render')
  })

  test('a value that becomes unknown takes the volume away', async () => {
    const result = await updated([set('south', ['top', 'offset'], unknown)])
    expect(result.get('south')).toMatchObject({ pieces: [], incomplete: [expect.stringContaining('il manque')] })
  })

  test('nothing is made again when nothing changed', async () => {
    const kept = await createShaper()
    kept.update(start())
    expect(kept.update(start(), []).size).toBe(0)
  })
})

describe('speed and memory', () => {
  const median = (times: number[]) => times.sort((a, b) => a - b)[Math.floor(times.length / 2)]!
  const timed = (work: () => void) => {
    const from = cpuTime()
    work()
    return cpuTime() - from
  }

  // Measured on the development machine: 100 ms and 4 ms. The limits leave room for a busy one.
  test('the villa is made in a blink, and a moved window at once', () => {
    expect(median(Array.from({ length: 7 }, () => timed(() => shaper.update(villa))))).toBeLessThan(400)
    let current: Project = villa
    const moves = Array.from({ length: 15 }, (_, i) => {
      const next = done(current, [set('first-south-1', ['position'], given(0.6 + (i % 5) * 0.1))])
      current = next.project
      return timed(() => shaper.update(next.project, next.changed))
    })
    expect(median(moves)).toBeLessThan(40)
  }, 30_000)

  test('200 updates leave the memory of the geometry library as it was', async () => {
    let memory: WebAssembly.Memory | undefined
    const instantiate = WebAssembly.instantiate
    WebAssembly.instantiate = (async (...given: Parameters<typeof instantiate>) => {
      const result = await instantiate(...given) as unknown as WebAssembly.WebAssemblyInstantiatedSource | WebAssembly.Instance
      const { exports } = 'instance' in result ? result.instance : result
      memory = Object.values(exports).find((one) => one instanceof WebAssembly.Memory)
      return result
    }) as typeof instantiate
    // The library is loaded once for all, and here it has to be seen loading.
    vi.resetModules()
    const fresh = await import('../src/shapes')
    const watched = await fresh.createShaper().finally(() => { WebAssembly.instantiate = instantiate })

    watched.update(villa)
    const before = memory!.buffer.byteLength
    // A façade with its glazing around a corner, a stair, a floor with holes and a railing.
    for (let i = 0; i < 200; i++) watched.update(villa, ['solid:first-corner', 'solid:ground-stair', 'solid:first-floor', 'solid:stairwell-railing'])
    expect(memory!.buffer.byteLength).toBe(before)
  }, 60_000)
})
