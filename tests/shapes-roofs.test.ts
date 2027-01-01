import { beforeAll, describe, expect, it } from 'vitest'
import type { Command, Id, Project } from '../src/core'
import { createShaper, type Shaper } from '../src/shapes'
import type { Shape } from '../src/shapes/types'
import { add, after, given, set } from './core-sample'
import { pitched, roofed } from './roofed-house'
import { at, box, element, extent, isClosed, opening, path, pieces, project, volume, wall } from './shapes-building'

/** Invented houses of 10 × 6 m, whose walls are 3.00 m high at the eaves. The roof is 0.20 m thick. */

const DEPTH = 0.2
/** At 45°, what the thickness of the roof takes of a height. */
const UPRIGHT = DEPTH * Math.SQRT2

const roof = (id: Id, slopes: Record<number, number>, own: Record<string, unknown> = {}): Command => element('roof', id, {
  outline: box(0, 0, 10, 6), holes: [], assembly: 'deck', top: at('above'), slopes: Object.fromEntries(Object.entries(slopes).map(([side, angle]) => [side, given(angle)])), ...own,
})
/** The ridge runs along the length, at 3.00 + 3.00 = 6.00 m. */
const gabled = (own?: Record<string, unknown>) => roof('roof', { 0: 45, 2: 45 }, own)
/** Across the end of the house, 0.20 m thick. */
const gable = (own: Record<string, unknown> = {}) => wall('gable', path([0.1, 0], [0.1, 6]), own)

let shaper: Shaper
let shapes: ReadonlyMap<Id, Shape>
beforeAll(async () => { shaper = await createShaper() })
const show = (...commands: Command[]) => {
  shaper.update(project(...commands))
  shapes = shaper.all()
}
const layers = (id: Id) => pieces(shapes.get(id), 'layer')

/** The most by which a corner is higher than its place is far to the north: on a slope of 45° that rises from y = 0, all that is under it has the same limit. */
const highestOverSlope = (solids: ReturnType<typeof layers>) => Math.max(...solids.flatMap(({ positions }) =>
  Array.from({ length: positions.length / 3 }, (_, i) => positions[3 * i + 2]! - positions[3 * i + 1]!)))

describe('a sloped roof in 3D', () => {
  it('has its layers', () => {
    show(gabled())
    // Each slope is 10.00 m long and covers 3.00 m: 2 × 10 × 3 × (t × √2).
    expect(layers('roof').map((piece) => volume(piece))).toEqual([0.02, 0.18].map((thickness) => expect.closeTo(60 * thickness * Math.SQRT2, 4)))
    expect(extent(...layers('roof')).z).toEqual([expect.closeTo(3 - UPRIGHT, 3), 6])
    expect(shapes.get('roof')!.incomplete).toEqual([])
  })

  it('shows the finish of its edge all around, and keeps its size', () => {
    show(gabled({ edge: 'steel' }))
    const edge = layers('roof').filter(({ finish }) => finish === 'steel')
    expect(layers('roof').map((piece) => volume(piece)).reduce((sum, one) => sum + one, 0)).toBeCloseTo(60 * DEPTH * Math.SQRT2, 3)
    // Along two eaves of 10.00 m and two verges of 6.00 m in plan: 32.00 m in all, 3 mm thick.
    expect(edge.map((piece) => volume(piece)).reduce((sum, one) => sum + one, 0)).toBeCloseTo(32 * UPRIGHT * 0.003, 3)
  })

  it('is flat and says why while a slope is unknown', () => {
    show(element('roof', 'roof', { outline: box(0, 0, 10, 6), holes: [], assembly: 'deck', top: at('above'), slopes: { 0: { status: 'unknown' } } }), gable({ top: at('above', 3) }))
    expect(layers('roof')).toEqual([])
    expect(shapes.get('roof')!.incomplete).toHaveLength(1)
    // Nothing is known of what is over the wall: 0.20 × 6.00 × 6.00.
    expect(volume(...layers('gable'))).toBeCloseTo(7.2, 4)
  })
})

describe('a dormer', () => {
  const dormer = (window: Record<string, unknown>) => ({
    id: 'dormer', kind: 'dormer', side: 0, position: given(4), up: given(1), width: given(2), height: given(1.5), walls: given(0.2), slopes: {}, window,
  })
  const size = { position: given(0.5), sill: given(0.2), width: given(1), height: given(0.8) }
  const front = () => pieces(shapes.get('roof'), 'body')[0]!

  it('has its window in its front', () => {
    show(gabled({ openings: [dormer(size)] }))
    const whole = volume(front())
    show(gabled({ openings: [dormer({ ...size, width: given(1.4), position: given(0.3) })] }))
    // 0.40 m wider, 0.80 m high, in a front 0.20 m thick.
    expect(whole - volume(front())).toBeCloseTo(0.4 * 0.8 * 0.2, 4)
    expect([pieces(shapes.get('roof'), 'glass').length, shapes.get('roof')!.incomplete]).toEqual([1, []])
    // Its foot is where the slope is at 1.00 m from the eaves, measured up the slope.
    const low = 3 + Math.SQRT1_2 + 0.2
    expect(extent(...pieces(shapes.get('roof'), 'frame')).z).toEqual([expect.closeTo(low, 3), expect.closeTo(low + 0.8, 3)])
  })

  it('stays closed while a size of its window is unknown, and when the window does not fit', () => {
    show(gabled({ openings: [dormer({ ...size, width: { status: 'unknown' } })] }))
    expect(pieces(shapes.get('roof'), 'glass')).toEqual([])
    expect(shapes.get('roof')!.incomplete).toEqual(["Une lucarne n'est pas encore percée : il manque la largeur de la fenêtre d'une lucarne."])
    show(gabled({ openings: [dormer({ ...size, width: given(1.8) })] }))
    expect(shapes.get('roof')!.incomplete).toEqual(["Une lucarne n'est pas percée : sa fenêtre dépasse de sa face avant."])
  })
})

describe('what stands under a sloped roof', () => {
  it('ends at its underside', () => {
    show(gabled(), gable({ top: at('above', 3) }))
    // Under the eaves 6.00 × (3.00 − 0.283), then the triangle 6.00 × 3.00 / 2, both 0.20 thick.
    const face = 6 * (3 - UPRIGHT) + 9
    expect(volume(...layers('gable'))).toBeCloseTo(0.2 * face, 3)
    expect(layers('gable').every(isClosed)).toBe(true)
  })
  it('ends at its underside along a curved edge without an overhang', () => {
    // A round end of 3.00 m radius, and one slope that rises from the south: its underside is at 3.00 − 0.283 + y.
    const end = { points: [[0, 6], [0, 0]], bulges: { 0: -1 } }
    show(
      roof('roof', { 0: 45 }, { outline: { points: [[0, 0], [10, 0], [10, 6], [0, 6]], bulges: { 3: -1 } } }),
      element('wall', 'round', { path: end, assembly: 'plain', line: 'right', external: true, base: at('floor'), top: at('above', 5.8) }),
    )
    // Half a ring between 2.80 and 3.00 m. The roof is as much higher to the north of y = 3.00 as it is lower to the south.
    const ring = (Math.PI / 2) * (3 ** 2 - 2.8 ** 2)
    expect(volume(...layers('round'))).toBeCloseTo(ring * (3 - UPRIGHT + 3), 2)
    expect(highestOverSlope(layers('round'))).toBeCloseTo(3 - UPRIGHT, 2)
    expect(layers('round').every(isClosed)).toBe(true)
  })
  it('goes through the roof when its top is higher than the ridge', () => {
    show(gabled(), gable({ top: at('above', 4) }))
    expect(volume(...layers('gable'))).toBeCloseTo(0.2 * 6 * 7, 4)
  })
  it('keeps its own top where no roof covers it', () => {
    show(gabled(), wall('fence', path([0, -5], [10, -5]), { top: at('above', 1) }))
    expect(volume(...layers('fence'))).toBeCloseTo(0.2 * 10 * 4, 4)
  })
  it('is made again when the slopes change', () => {
    const before = project(gabled(), gable({ top: at('above', 3) }))
    shaper.update(before)
    const steep = after(before, [{ do: 'set', in: 'elements', id: 'roof', field: ['slopes', 0], to: given(30) }, { do: 'set', in: 'elements', id: 'roof', field: ['slopes', 2], to: given(30) }])
    expect([...shaper.update(steep, ['solid:roof']).keys()].sort()).toEqual(['gable', 'roof'])
  })
  it('is cut with the window in it and the pillar beside it', () => {
    show(
      gabled(), gable({ top: at('above', 3) }), opening('window', 'gable', 'window', [2, 2, 2, 3]),
      element('pillar', 'pillar', { outline: box(4, 0, 4.4, 0.4), base: at('floor'), top: at('above', 3) }),
    )
    // The window is 2.00 wide, from 2.00 to 5.00 m high, all under the slopes: at 2.00 m from the eaves they are 5.00 − 0.283 high.
    // So two corners of it are cut off, 0.283 wide and as high.
    expect(volume(...layers('gable'))).toBeCloseTo(0.2 * (6 * (3 - UPRIGHT) + 9 - 6 + UPRIGHT ** 2), 3)
    // From 3.00 − 0.283 at the eaves, 0.40 higher at the other side: 0.20 more on average.
    expect(volume(...pieces(shapes.get('pillar'), 'body'))).toBeCloseTo(0.16 * (3.2 - UPRIGHT), 4)
    expect(Math.max(...pieces(shapes.get('window'), 'glass').map((glass) => extent(glass).z[1]))).toBeLessThan(5)
  })
})

describe('what goes up through a sloped roof', () => {
  const chimney = (top: number) => element('pillar', 'chimney', { outline: box(4, 1, 4.5, 1.5), base: at('floor'), top: at('above', top) })

  it('takes its place from the roof', () => {
    show(gabled())
    const whole = volume(...layers('roof'))
    show(gabled(), chimney(4))
    expect(volume(...pieces(shapes.get('chimney'), 'body'))).toBeCloseTo(0.25 * 7, 4)
    expect(whole - volume(...layers('roof'))).toBeCloseTo(0.25 * UPRIGHT, 4)
  })
  it('gives it back when it ends lower', () => {
    const before = project(gabled(), chimney(4))
    shaper.update(before)
    const lower = after(before, [{ do: 'set', in: 'elements', id: 'chimney', field: ['top', 'offset'], to: given(3) }])
    expect([...shaper.update(lower, ['solid:chimney']).keys()].sort()).toEqual(['chimney', 'roof'])
    // 60 m² × 0.20 m × √2.
    expect(volume(...pieces(shaper.all().get('roof'), 'layer'))).toBeCloseTo(60 * UPRIGHT, 3)
  })
})

describe('the ceiling of a room under the slopes', () => {
  const linedWith = (more: Record<string, unknown> = {}) => after(roofed([
    add('finishes', { id: 'paint', name: 'Peinture', pattern: 'plain', colour: '#ffffff' }), pitched(more),
  ]), [set('attic-room', ['finishes'], { ceiling: 'paint' })])
  const liningOf = (house: Project) => {
    shaper.update(house)
    return pieces(shaper.all().get('attic-room'), 'lining')
  }

  it('follows the slopes up to the ridge, from wall to wall', () => {
    const lining = liningOf(linedWith())
    // 9.60 × 5.60 m in plan, 3 mm thick measured upright.
    expect(volume(...lining)).toBeCloseTo(9.6 * 5.6 * 0.003, 4)
    // Under the ridge, and 0.20 m in from the eaves.
    expect(extent(...lining).z).toEqual([expect.closeTo(4.2 - UPRIGHT - 0.003, 3), expect.closeTo(7 - UPRIGHT, 3)])
    expect(lining.every(({ carrier }) => carrier?.isRoof && carrier.storey === 'attic')).toBe(true)
  })

  it('is open under a roof window', () => {
    const window = { id: 'window', kind: 'window', side: 0, position: given(4), up: given(2), width: given(1), length: given(Math.SQRT2) }
    // 1.00 m wide and 1.00 m long in plan.
    expect(volume(...liningOf(linedWith({ openings: [window] })))).toBeCloseTo((9.6 * 5.6 - 1) * 0.003, 4)
  })
})
