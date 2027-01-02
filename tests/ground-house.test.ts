import { describe, expect, it } from 'vitest'
import { apply, type Command } from '../src/project'
import { createDigger, groundAt, groundDrawn, groundFacade, groundSection, readGround } from '../src/ground'
import { above, areaOf, at, box, build, flat, given, held, house, isClosed, levels, line, noSea, open, plot, point, slab, sliceOf, terrainOf, unknown, volumeOf, walls } from './ground-building'

const digger = await createDigger()
const rounded = (points: readonly (readonly [number, number])[]) => points.map(([x, z]) => [Math.round(x * 100) / 100 + 0, Math.round(z * 100) / 100 + 0])

describe('a cellar in level ground', () => {
  const terrain = terrainOf(plot([flat('terrain', box(-20, -20, 20, 20), -0.3)]), house)

  it('leaves the earth around and under it in a section', () => {
    const { earth, top, before } = groundSection(terrain, line([-20, 4], [20, 4]))
    // Down to 1 m under the floor: −3,20 − 1,00 = −4,20. 40 × 3,90 − 10 × 2,90 = 127 m².
    expect(areaOf(earth)).toBeCloseTo(127, 3)
    expect(top.map(({ kind, points }) => [kind, rounded(points)])).toEqual([['given', [[-20, -0.3], [0, -0.3]]], ['given', [[10, -0.3], [20, -0.3]]]])
    expect(before.map(rounded)).toEqual([[[0, -0.3], [10, -0.3]]])
  })

  it('is taken out of the closed volume of the ground', () => {
    const { earth } = digger(terrain)
    // 1600 × 3,90 − 80 × 2,90 = 6008 m³.
    expect(isClosed(earth!)).toBe(true)
    expect(volumeOf(earth!)).toBeCloseTo(6008, 0)
  })

  it('shows its buried part on a façade, without its top edge', () => {
    const { top, buried } = groundFacade(terrain, 90)!
    expect(top.map(({ points }) => rounded(points))).toEqual([[[-20, -0.3], [20, -0.3]]])
    expect(buried).toHaveLength(1)
    expect(rounded(buried[0]!).toSorted(([a], [b]) => a! - b!)).toEqual(expect.arrayContaining([[0, -3.2], [10, -3.2], [0, -0.3], [10, -0.3]]))
  })
})

describe('a house on a slope with a yard in front of the cellar', () => {
  // 1 m up over 20 m along x. The yard lies against the south façade, 1,50 m deep with walls of 0,20 m.
  const ground = plot([point('A', [-10, -10], above(-1)), point('B', [10, -10], above(0)), point('C', [-10, 15], above(-1)), point('D', [10, 15], above(0))], [
    { id: 'y', kind: 'well', outline: box(3, -1.5, 6, 0), bottom: at('below', 1), sides: [held(0.2), held(0.2), open, held(0.2)] },
  ])
  const terrain = terrainOf(ground, house)

  it('follows the slope and the yard along the façade', () => {
    const { top } = groundFacade(terrain, 90)!
    const dug = top.find(({ kind }) => kind === 'dug')!
    // The land at x: −0,50 + x/20. At 2,80: −0,36. At 6,20: −0,19. The yard: −3,00 + 1,00 = −2,00.
    expect(rounded(dug.points)).toEqual([[2.8, -0.36], [2.8, -2], [6.2, -2], [6.2, -0.19]])
  })

  it('agrees between the sections and the volume', () => {
    const { earth, walls: retaining } = digger(terrain)
    for (const y of [-5, -1, 4, 7.9, 12]) {
      const section = groundSection(terrain, line([-20, y], [20, y]))
      expect(areaOf(section.earth)).toBeCloseTo(sliceOf(earth!, y), 1)
      expect(areaOf(section.walls)).toBeCloseTo(retaining.reduce((sum, { volume }) => sum + sliceOf(volume, y), 0), 2)
    }
  })

  it('tells someone outside how high the ground is', () => {
    // −0,50 − 10/20 = −1,00 in front of the house, −2,00 in the yard.
    expect(groundAt(terrain, [-10, -10])).toBeCloseTo(-1, 6)
    expect(groundAt(terrain, [4.5, -1])).toBeCloseTo(-2, 6)
    // In the house, on a wall of the yard, and out of the plot.
    expect([[5, 4], [2.9, -1], [25, 0]].map(([x, y]) => groundAt(terrain, [x!, y!]))).toEqual([null, null, null])
  })

  it('cuts the walls of the yard', () => {
    const section = groundSection(terrain, line([-20, -1], [20, -1]))
    // Left wall, from −2,00 to −0,35 in its middle: 0,20 × 1,645. Right wall, to −0,195: 0,20 × 1,805. Together 0,69 m².
    expect(areaOf(section.walls)).toBeCloseTo(0.69, 3)
  })

  it('draws on paper without leaving its own outline', () => {
    const { under, over } = groundDrawn(groundSection(terrain, line([-20, -1], [20, -1])), 20)
    expect(under.length).toBeGreaterThan(10)
    const points = [...under, ...over].flatMap((mark) => (mark.kind === 'line' ? mark.points : []))
    expect(points.length).toBeGreaterThan(10)
    // 20 mm for 1 m, 40 m wide.
    expect(points.every(([x]) => x >= -400.001 && x <= 400.001)).toBe(true)
  })
})

it('carries earth over a cellar that goes on under the garden', () => {
  const buried = build([
    ...levels,
    ...walls('c', 'cellar', box(0, 0, 10, 8), at('below', -0.2), at('zero', -0.5)),
    slab('cf', 'cellar', box(0, 0, 10, 8), at('below')),
    slab('cr', 'cellar', box(0, 0, 10, 8), at('zero', -0.5), 'roof'),
  ])
  const terrain = terrainOf(plot([flat('terrain', box(-20, -20, 20, 20), 0)]), buried)
  const { earth, top } = groundSection(terrain, line([-20, 4], [20, 4]))
  // 40 × 4,20 − 10 × (3,20 − 0,50) = 141 m², and the ground goes on over the roof.
  expect(areaOf(earth)).toBeCloseTo(141, 3)
  expect(top.map(({ points }) => rounded(points))).toEqual([[[-20, 0], [20, 0]]])
  expect(volumeOf(digger(terrain).earth!)).toBeCloseTo(1600 * 4.2 - 80 * 2.7, 0)
})

describe('a cellar whose floor is not drawn', () => {
  const land = plot([flat('terrain', box(-20, -20, 20, 20), -0.3)])
  const bare = (more: Command[] = []) => {
    const result = apply(house, [{ do: 'remove', from: 'elements', id: 'cf' }, ...more], 'architect')
    if (!result.ok) throw new Error(result.reason)
    return result.project
  }
  const room: Command = { do: 'add', to: 'elements', entry: { id: 'cave', type: 'room', storey: 'cellar', name: 'Cave', at: [5, 4], use: 'interior' } }

  it('is not full of earth once a room is named between its walls: one stands on the earth at the level of the storey', () => {
    const terrain = terrainOf(land, bare([room]))
    const { earth } = groundSection(terrain, line([-20, 4], [20, 4]))
    // Two walls of 0,30 m from −3,20 to −0,30, and 9,40 m of air between them from −3,00: 156 − 1,74 − 9,40 × 2,70 = 128,88 m².
    expect(areaOf(earth)).toBeCloseTo(128.88, 3)
    expect(groundAt(terrain, [5, 4])).toBeNull()
    expect(volumeOf(digger(terrain).earth!)).toBeCloseTo(1600 * 3.9 - (80 - 9.4 * 7.4) * 2.9 - 9.4 * 7.4 * 2.7, 0)
  })

  it('stays in the earth while nothing says that it is a room', () => {
    // Only the walls are taken out: the floor above lies over the land.
    expect(areaOf(groundSection(terrainOf(land, bare()), line([-20, 4], [20, 4])).earth)).toBeCloseTo(156 - 1.74, 3)
  })

  it('changes nothing where the floor is drawn', () => {
    const result = apply(house, [room], 'architect')
    if (!result.ok) throw new Error(result.reason)
    expect(areaOf(groundSection(terrainOf(land, result.project), line([-20, 4], [20, 4])).earth)).toBeCloseTo(127, 3)
  })
})

/** Beside the house, 15 risers of 0,18 m from −3,00 up to the land at −0,30, over 3 m along x from 12 to 15, 1 m wide. */
describe('steps outside that go down into the land', () => {
  const land = plot([flat('terrain', box(-20, -20, 20, 20), -0.3)])
  const steps = (own: Record<string, unknown> = {}): Command => ({ do: 'add', to: 'elements', entry: {
    id: 'steps', type: 'stair', storey: 'cellar', name: 'Perron', path: { points: [[12, 4], [15, 4]] }, width: given(1), risers: given(15), from: at('below'), to: at('zero', -0.3), thickness: given(0.15), ...own,
  } })
  const withSteps = (...commands: Command[]) => {
    const result = apply(house, commands, 'architect')
    if (!result.ok) throw new Error(result.reason)
    return result.project
  }

  const alone = volumeOf(digger(terrainOf(land, house)).earth!)

  it('are not buried: the earth is taken away above the line of their steps, up to the sky', () => {
    const terrain = terrainOf(land, withSteps(steps()))
    const { earth, top } = groundSection(terrain, line([-20, 4], [20, 4]))
    // From −3,00 at the first riser to −3,00 + 14 × 0,18 = −0,48 at the last one: 3 × (2,70 + 0,18) / 2 = 4,32 m² less than around the house alone.
    expect(areaOf(earth)).toBeCloseTo(127 - 4.32, 3)
    expect(top.filter(({ kind }) => kind === 'given').map(({ points }) => rounded(points))).toEqual([[[-20, -0.3], [0, -0.3]], [[10, -0.3], [12, -0.3]], [[15, -0.3], [20, -0.3]]])
    expect(alone - volumeOf(digger(terrain).earth!)).toBeCloseTo(4.32, 1)
    // Nobody stands on the earth there, and beside the steps it is as before.
    expect([[13.5, 4], [13.5, 4.6]].map(([x, y]) => groundAt(terrain, [x!, y!]))).toEqual([null, -0.3])
  })

  it('keep the earth over them where a roof covers them, and a landing is level', () => {
    // Up to −1,50 only, with a landing of 1 m, under a roof whose underside is at −1,20 and that carries the garden.
    const deck = slab('deck', 'cellar', box(11, 3, 16, 5), at('zero', -1), 'roof')
    const covered = withSteps(steps({ to: at('below', 1.5), risers: given(8), landings: [{ at: given(0.9), length: given(1) }] }), deck)
    const [terrain, clear] = [terrainOf(land, covered), terrainOf(land, withSteps(deck))]
    const cut = (from: typeof terrain) => groundSection(from, line([-20, 4.2], [20, 4.2]))
    expect(groundAt(terrain, [12.2, 4.2])).toBe(-0.3)
    expect(cut(terrain).top.map(({ points }) => rounded(points))).toEqual(cut(clear).top.map(({ points }) => rounded(points)))
    // Under the roof, the air goes from the steps up to −1,20: 1,80 m at the first riser, 0,30 m and a riser at the last one.
    const air = areaOf(cut(clear).earth) - areaOf(cut(terrain).earth)
    expect(air).toBeGreaterThan(3 * (1.8 + 0.3) / 2)
    expect(air).toBeLessThan(3 * 1.8)
    // The landing is level: 0,50 m along it, the air is as high as 0,50 m further.
    const high = (x: number) => areaOf(groundSection(terrain, line([x, 3], [x, 5])).earth)
    expect(high(13.2)).toBeCloseTo(high(13.7), 3)
    expect(high(12.5)).toBeLessThan(high(13.2) - 0.1)
  })

  it('change nothing inside the house, and count as incomplete while their steps are unknown', () => {
    const inside = steps({ path: { points: [[2, 4], [5, 4]] }, to: at('zero') })
    expect(volumeOf(digger(terrainOf(land, withSteps(inside))).earth!)).toBeCloseTo(alone, 3)
    const { incomplete, terrain } = readGround(withSteps(steps({ risers: unknown })), land, noSea)
    expect(incomplete).toEqual(['steps'])
    expect(areaOf(groundSection(terrain!, line([-20, 4], [20, 4])).earth)).toBeCloseTo(127, 3)
    // Inside the house the air of the cellar is there already, and high above the land nothing waits for them.
    expect(readGround(withSteps(steps({ path: { points: [[2, 4], [5, 4]] }, to: at('zero'), risers: unknown })), land, noSea).incomplete).toEqual([])
    expect(readGround(withSteps(steps({ risers: unknown, from: at('top'), to: at('top', 2) })), land, noSea).incomplete).toEqual([])
  })
})

describe('a cellar that misses a value', () => {
  const land = plot([flat('terrain', box(-20, -20, 20, 20), 0)])
  const readWith = (command: Command) => {
    const result = apply(house, [command], 'architect')
    if (!result.ok) throw new Error(result.reason)
    return readGround(result.project, land, noSea)
  }

  it('misses nothing while every value is known', () => {
    const { incomplete, terrain } = readGround(house, land, noSea)
    expect(incomplete).toEqual([])
    // 40 × 4,20 − 10 × 3,20 = 136 m².
    expect(areaOf(groundSection(terrain!, line([-20, 4], [20, 4])).earth)).toBeCloseTo(136, 3)
  })

  it('names the walls and the floor that have earth in their place', () => {
    const { incomplete, questions } = readWith({ do: 'set', in: 'levels', id: 'below', field: ['elevation'], to: unknown })
    expect(incomplete.toSorted()).toEqual(['c0', 'c1', 'c2', 'c3', 'cf'])
    // The core asks for the level.
    expect(questions).toEqual([])
  })

  it('names the lowest floor when its thickness is unknown, and not those above the land', () => {
    const { incomplete } = readWith({ do: 'set', in: 'assemblies', id: 'floors', field: ['layers'], to: [{ name: 'Béton', role: 'structure', thickness: unknown }] })
    expect(incomplete).toEqual(['cf'])
  })
})
