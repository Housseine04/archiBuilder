import { describe, expect, it } from 'vitest'
import { apply, type Command } from '../src/project'
import { createDigger, groundAt, groundDrawn, groundFacade, groundSection, readGround } from '../src/ground'
import { above, areaOf, at, box, build, flat, held, house, isClosed, levels, line, noSea, open, plot, point, slab, sliceOf, terrainOf, unknown, volumeOf, walls } from './ground-building'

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
