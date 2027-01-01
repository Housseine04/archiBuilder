import { describe, expect, test } from 'vitest'
import type { Workshop } from '../src/app/context'
import { neighboursOf, neighboursReady } from '../src/app/croquis/neighbours'
import { createStore } from '../src/app/store'
import { createCroquis } from '../src/app/worker/croquis'
import { createDrawings } from '../src/app/worker/drawings'
import { makeModel } from '../src/around/model'
import type { Project, Surroundings } from '../src/core/types'
import type { Neighbour } from '../src/croquis'
import { CROQUIS } from '../src/croquis/titles'
import { wholeSvg } from '../src/croquis/svg'
import { sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import { around as surroundings, box, neighbour, town } from './around-town'
import { readPdf } from './draw-reading'

/** What « Tout exporter » and the page of the croquis get from the worker. */

/** The middle of the circle of the horizon, in millimetres on A3. */
const MIDDLE = [158, 125] as const
const villa = sampleVilla()
const shaper = await createShaper()
shaper.update(villa)
const shapes = shaper.all()
const open = (project: Project) => createCroquis(() => project, () => shapes)

/** Two invented houses to the east, as the maps give them: one is 6 m high, and nobody knows how high the other one is. */
const east: Neighbour[] = [20, 30].map((x, i) => ({ footprint: [{ outer: [[x, 0], [x + 6, 0], [x + 6, 8], [x, 8]], holes: [] }], height: i === 0 ? 6 : null }))

describe('the croquis in a PDF', () => {
  test('come after the drawings, one on each sheet of the project', async () => {
    const croquis = await open(villa).pages({ ids: CROQUIS, neighbours: [] })
    const { pdf, left } = await createDrawings(() => shapes).pdf(villa, { drawings: ['plan:ground', 'elevation:south'], pictures: [] }, croquis)
    // A plan, a façade and six croquis, all of them on A2.
    const { pages, sizes } = readPdf(pdf!)
    expect(pages).toHaveLength(8)
    expect(sizes).toEqual(Array(8).fill([594, 420].map((size) => expect.closeTo(size, 0))))
    expect(left).toEqual([])
  }, 30_000)

  test('are left out while the project says nothing of its sheets', async () => {
    const bare = { ...villa, settings: { ...villa.settings, sheetFormat: null } }
    expect(await open(bare).pages({ ids: CROQUIS, neighbours: [] })).toEqual([])
  })
})

describe('the neighbours', () => {
  const around = { credits: [{ text: 'Carte inventée', link: 'https://example.org' }] } as unknown as Surroundings
  const located = { ...villa, settings: { ...villa.settings, around } }

  test('come to the croquis of the site when they arrive, and the same ones change nothing', async () => {
    const croquis = open(located)
    const site = async (neighbours: Neighbour[]) => wholeSvg(await croquis.sheet({ id: 'site', neighbours }))
    const alone = await site([])
    const beside = await site(east)
    expect(beside).not.toBe(alone)
    expect(await site(structuredClone(east))).toBe(beside)
    expect(await site([])).toBe(alone)
  }, 30_000)

  test('are drawn on the croquis of the site as the architect changed them: redrawn, added or hidden', async () => {
    // A shop a few metres east of the villa, well inside the circle of the croquis.
    const maps = town({ neighbours: [neighbour('o-shop', box(18, 0, 6, 6), { height: 9 })] })
    const beside = (own: Partial<Surroundings>) => makeModel(maps, { around: surroundings(own), north: 90, footprint: [], hasBasement: false })!.beside
    const croquis = open(located)
    const site = async (neighbours: Neighbour[]) => wholeSvg(await croquis.sheet({ id: 'site', neighbours }))
    const [alone, onMap] = [await site([]), await site(beside({}))]
    const redrawn = await site(beside({ corrections: { 'o-shop': { outline: [{ outer: box(18, 0, 6, 9), holes: [] }] } } }))
    const added = await site(beside({ own: { 'a-1': { outline: [{ outer: box(-10, 0, 6, 6), holes: [] }], height: 6 } } }))
    expect(new Set([alone, onMap, redrawn, added]).size).toBe(4)
    expect(await site(beside({ corrections: { 'o-shop': { hidden: true } } }))).toBe(alone)
  }, 30_000)

  test('are no longer asked for, and the maps are credited on the sheet', async () => {
    const croquis = open(located)
    const before = await croquis.sheet({ id: 'site', neighbours: [] })
    const after = await croquis.sheet({ id: 'site', neighbours: east })
    expect(before.missing).toContain('Voisins et limites du terrain non donnés.')
    expect(after.missing.filter((text) => text.includes('Voisins'))).toEqual([])
    /** Strokes in the corner at the bottom right: 120 mm wide and 12 mm high on A3. */
    const inCorner = ({ svg, at: [left, bottom], scale, height }: typeof before) => [...svg.matchAll(/ d="M([\d.]+) ([\d.]+)/g)]
      .filter(([, x, y]) => (Number(x) - left) / scale > 190 && (Number(x) - left) / scale < 310 && (height - Number(y) - bottom) / scale < 12 && (height - Number(y) - bottom) / scale > 0).length
    expect(inCorner(before)).toBe(0)
    expect(inCorner(after)).toBeGreaterThan(20)
  }, 30_000)

  test('stop at the horizon, and those beyond it are not drawn', async () => {
    const croquis = open(located)
    const block = (y: number): Neighbour => ({ footprint: [{ outer: [[-100, y], [100, y], [100, y + 100], [-100, y + 100]], holes: [] }], height: 12 })
    const at = (neighbours: Neighbour[]) => croquis.sheet({ id: 'site', neighbours })
    const pathsOf = ({ svg }: { svg: string }) => [...svg.matchAll(/ d="([^"]+)"/g)].map(([, d]) => d!)
    const alone = await at([])
    expect(pathsOf(await at([block(60)]))).toEqual(pathsOf(alone))
    const sheet = await at([block(21)])
    const before = new Set(pathsOf(alone))
    const added = pathsOf(sheet).filter((d) => !before.has(d))
    /** From the middle of the circle, in millimetres on A3. The credit, 9 mm from the edge, is written below everything else. */
    const far = added.flatMap((d) => [...d.matchAll(/([\d.]+) ([\d.]+)/g)].map(([, x, y]): [number, number] => [
      (Number(x) - sheet.at[0]) / sheet.scale, (sheet.height - Number(y) - sheet.at[1]) / sheet.scale])).filter(([, y]) => y > 14)
    expect(far.length).toBeGreaterThan(10)
    // Its radius is 117 mm, and the hand goes a little too far at the end of a stroke.
    expect(Math.max(...far.map(([x, y]) => Math.hypot(x - MIDDLE[0], y - MIDDLE[1])))).toBeLessThan(120)
  }, 30_000)

  test('are those of the surroundings of the project, which are only opened when it has some', async () => {
    const state = createStore<{ isWorking: boolean; model: { beside: Neighbour[] } | null }>({ isWorking: true, model: null })
    let opened = 0
    const workshop = (project: Project) => ({ desk: { state: { get: () => ({ project }) } }, own: () => ++opened && { state } }) as unknown as Workshop
    expect([neighboursOf(workshop(villa)), await neighboursReady(workshop(villa)), opened]).toEqual([[], [], 0])
    // « Tout exporter » waits for the maps, and a croquis on the screen follows them.
    expect(neighboursOf(workshop(located))).toEqual([])
    const ready = neighboursReady(workshop(located))
    state.set({ model: { beside: east } })
    state.set({ isWorking: false })
    expect(await ready).toBe(east)
    expect(neighboursOf(workshop(located))).toBe(east)
  })
})
