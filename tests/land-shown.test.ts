import { describe, expect, test } from 'vitest'
import { createLandscaper, heightOfLand, type Ground, type Land } from '../src/ground'
import type { Command, Project } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { above, at, box, build, house, isClosed, levels, point, slab, unknown, volumeOf, walls } from './ground-building'
import { ground, halves, halvesIn, landOf } from './land-house'

/** Each time as if the project had just been opened. */
const open = async (project: Project): Promise<Land | null | undefined> => (await createLandscaper())(project)
const shown = async (project: Project): Promise<Land> => {
  const land = await open(project)
  if (!land) throw new Error('no land')
  return land
}
const lowestOf = (land: Land) => land.earth!.positions.reduce((low, value, i) => (i % 3 === 2 ? Math.min(low, value) : low), Infinity)

describe('the ground in 3D', () => {
  test('stays the flat one of before for a house without a cellar, as long as nothing is said of it', async () => {
    expect(await open(sampleVilla())).toBeNull()
  })

  test('opens for a cellar, and says that its height is not known', async () => {
    const land = await shown(house)
    expect(land.notes).toEqual(["Sol montré au niveau 0,00 : sa hauteur n'est pas donnée."])
    expect(land.beyond).toBeNull()
    expect(heightOfLand(land, [100, -40])).toBeCloseTo(-0.03, 9)
  })

  test('goes on everywhere at the one height that is given', async () => {
    const land = await shown(build([...halves, ...landOf(undefined, -0.3)]))
    expect(land.notes).toEqual([])
    expect([land.foot.low, land.foot.high]).toEqual([-0.3, -0.3])
    expect(heightOfLand(land, [100, -40])).toBeCloseTo(-0.3, 9)
  })

  test('makes place for the cellar, for the yard and for the foot of the walls', async () => {
    const land = await shown(halvesIn())
    // Under the plot of 40 m by 40 m, from −0,30 down.
    const block = 1600 * (-0.3 - lowestOf(land))
    const cellar = 8 * 8 * (3.2 - 0.3)
    // 5 m by 3 m, and walls of 0,20 m on three sides.
    const yard = 5.4 * 3.2 * (3 - 0.3)
    // The three walls of the east part go down to −0,80.
    const feet = 0.3 * (6 + 8 + 6 - 2 * 0.3) * (0.8 - 0.3)
    expect(volumeOf(land.earth!)).toBeCloseTo(block - cellar - yard - feet, 0)
    expect([land.earth!, land.beyond!, ...land.walls].map(isClosed)).toEqual([true, true, true, true, true].slice(0, 2 + land.walls.length))
    // The yard reaches from its bottom to the land.
    expect(land.dug!.from[2]).toBeCloseTo(-3, 9)
    expect(land.dug!.to[2]).toBeCloseTo(-0.3, 9)
  })

  test('lies at the given level outside the plot, and goes on as the plot ends without one', async () => {
    const plot: Ground = { ...ground(0), marks: [point('p', [0, 0], above(1))] }
    const [given, carried] = [await shown(build([...halves, ...landOf(plot, -0.3)])), await shown(build([...halves, ...landOf(plot)]))]
    // The plot ends at x = 24.
    expect([23, 25].map((x) => heightOfLand(given, [x, 0]))).toEqual([1, -0.3])
    expect([23, 25].map((x) => heightOfLand(carried, [x, 0]))).toEqual([1, 1])
  })

  test('shows what is dug even when the heights of the land are missing', async () => {
    const plot: Ground = { ...ground(0), marks: [point('p', [0, 0], { above: 'zero', value: unknown })] }
    const land = await shown(build([...halves, ...landOf(plot)]))
    expect(land.notes[0]).toBe('Sol montré au niveau 0,00 : ses hauteurs manquent.')
    expect(land.walls.length).toBeGreaterThan(0)
  })

  test('is made again only when it changed', async () => {
    const landscape = await createLandscaper()
    const project = halvesIn()
    expect(landscape(project)).toBeTruthy()
    expect(landscape(project)).toBeUndefined()
    expect(landscape(halvesIn(ground(-0.5)), ['room:living'])).toBeUndefined()
    expect(landscape(halvesIn(ground(-0.5)), ['ground'])!.foot.low).toBeCloseTo(-0.5, 9)
  })

  test('is taken away when the cellar is', async () => {
    const landscape = await createLandscaper()
    expect(landscape(house)).toBeTruthy()
    const above0: Command[] = [...levels, ...walls('g', 'ground', box(0, 0, 10, 8), at('zero'), at('top')), slab('gr', 'ground', box(0, 0, 10, 8), at('top'), 'roof')]
    expect(landscape(build(above0), [])).toBeNull()
  })
})
