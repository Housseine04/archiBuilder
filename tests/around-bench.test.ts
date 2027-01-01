import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { createAroundBench, type AroundDesk } from '../src/app/around/bench'
import { showIn } from '../src/app/around/show'
import { createStore } from '../src/app/store'
import { giveZero, hide, removeSurroundings, standAt } from '../src/around/commands'
import { readExtract, writeExtract } from '../src/around/file'
import { makeModel } from '../src/around/model'
import type { Survey } from '../src/around/survey'
import type { AroundModel, Extract, LandShape } from '../src/around/types'
import { createSession } from '../src/core'
import type { Command, Project } from '../src/core/types'
import { sampleVilla } from '../src/samples/villa'
import type { Viewer } from '../src/view/types'
import { box, given, neighbour, town, unknown } from './around-town'

/** The villa on a desk, with a survey that gives an invented town and does the work here instead of in a worker. */
function bench({ north = given(82) as Project['settings']['north'], relay = null as string | null } = {}) {
  const villa = sampleVilla()
  villa.settings.north = north
  const session = createSession(villa)
  const state = createStore({ project: session.project, land: null as LandShape | null })
  const told: Array<string | null> = []
  const desk: AroundDesk = {
    state,
    setHeights: (heights) => void told.push(heights && heights.id),
    run(label, commands) {
      const result = session.run(commands, { author: 'architect', label })
      state.set({ project: session.project })
      return result.ok ? null : result.reason
    },
  }
  const files = new Map<string, Blob>()
  let open: Extract | null = null
  let count = 0
  const relays: Array<string | null> = []
  const model = vi.fn<Survey['model']>(async (order) => (open?.id === order.around.extract ? makeModel(open, order) : null))
  const survey: Survey = {
    async collect({ centre, id, relay: path }) {
      relays.push(path)
      open = town({ id, centre, neighbours: [neighbour(`n${++count}`, box(60, 60, 10, 10), { height: 9 })], trees: [{ id: 'oak', at: [90, 60], height: 7 }] })
      return { extract: open, file: await writeExtract(open) }
    },
    open: async (file) => (open = await readExtract(file)),
    model, chart: () => Promise.reject(new Error()), dispose: () => undefined,
  }
  const made = createAroundBench(desk, {
    read: async (id) => files.get(id), keep: async (id, file) => void files.set(id, file),
    keepOnly: async (id) => { for (const key of [...files.keys()]) if (key !== id) files.delete(key) },
  }, () => relay, survey)
  return {
    bench: made, files, model, relays, told,
    setLand: (land: LandShape | null) => state.set({ land }), project: () => session.project,
    run: (commands: Command[]) => desk.run('Essai', commands),
    undo() {
      session.undo()
      state.set({ project: session.project })
    },
    settled: () => vi.waitFor(() => { if (made.state.get().isWorking) throw new Error('still working') }, { timeout: 15000 }),
  }
}

const HERE = { at: { latitude: 50.85, longitude: 4.35 }, label: null }
const THERE = { at: { latitude: 51.05, longitude: 3.72 }, label: null }

// The page that the path of our server belongs to.
beforeAll(() => vi.stubGlobal('location', { href: 'https://archi.test/' }))
afterAll(() => vi.unstubAllGlobals())

describe('the surroundings on the desk', () => {
  test('they are kept as one file, and shown once level 0,00 is answered', async () => {
    const { bench: desk, files, run, settled, project } = bench()
    await desk.collect(HERE)
    await settled()
    expect([...files.keys()]).toEqual([project().settings.around!.extract])
    expect(project().settings.location).toEqual(HERE.at)
    expect(desk.state.get().extract!.neighbours).toHaveLength(1)
    expect(desk.state.get().model).toBeNull()
    expect(run(giveZero(30))).toBeNull()
    await settled()
    expect(desk.state.get().model!.counts.measured).toBe(1)
  }, 20000)

  test('the plot that the architect drew takes the place of the maps, and follows what the worker makes of it', async () => {
    const { bench: desk, run, settled, project, setLand, model, told } = bench()
    await desk.collect(HERE)
    run(giveZero(30))
    await settled()
    // The land of a project without a plot is the one that the maps replace.
    const calls = model.mock.calls.length
    const [flat, raised] = [0, 1].map((height): LandShape => ({
      outline: { outer: box(-20, -20, 50, 50), holes: [] }, level: height, foot: { low: height, high: height },
      surface: { points: [[-99, -99, height], [99, -99, height], [0, 99, height]], triangles: [[0, 1, 2]], given: 1 },
    })) as [LandShape, LandShape]
    setLand(flat)
    await settled()
    expect(model).toHaveBeenCalledTimes(calls)

    const plot = { outline: { points: box(-20, -20, 50, 50) }, marks: [], digs: [] }
    expect(run([{ do: 'settings', field: ['ground'], to: plot }])).toBeNull()
    await settled()
    expect(desk.state.get().model!.land).toEqual(flat)
    setLand(raised)
    await settled()
    expect(desk.state.get().model!.land).toEqual(raised)

    expect(told).toEqual([project().settings.around!.extract])
    run(removeSurroundings(project().settings))
    await settled()
    expect(told.at(-1)).toBeNull()
    expect(project().settings.ground!.zero).toEqual(given(30))
  }, 20000)

  test('without a north, nothing is shown', async () => {
    const { bench: desk, run, settled, model } = bench({ north: unknown })
    await desk.collect(HERE)
    run(giveZero(30))
    await settled()
    expect(desk.state.get().model).toBeNull()
    expect(model).not.toHaveBeenCalled()
  })

  test('an undo brings the place before back from its file, without asking the maps again', async () => {
    const { bench: desk, files, undo, settled, project } = bench()
    await desk.collect(HERE)
    const first = project().settings.around!.extract
    await desk.collect(THERE)
    await settled()
    expect(desk.state.get().extract!.neighbours[0]!.id).toBe('n2')
    undo()
    await settled()
    expect(project().settings.around!.extract).toBe(first)
    expect(desk.state.get().extract!.neighbours[0]!.id).toBe('n1')
    expect(files.size).toBe(2)
    // Once the project is closed, only the file in use stays.
    desk.dispose()
    expect([...files.keys()]).toEqual([first])
  })

  test('removed in one action, and the file goes when the project is closed', async () => {
    const { bench: desk, files, run, settled } = bench()
    await desk.collect(HERE)
    run(removeSurroundings())
    await settled()
    expect(desk.state.get()).toMatchObject({ extract: null, model: null, trouble: null })
    desk.dispose()
    expect(files.size).toBe(0)
  })

  test('several changes in a row end with the last one', async () => {
    const { bench: desk, run, settled, model, project } = bench()
    await desk.collect(HERE)
    for (const height of [29, 29.5, 30]) run(giveZero(height))
    run(hide(project().settings.around!, ['n1']))
    await settled()
    expect(desk.state.get().model!.counts.measured).toBe(0)
    // One for the first change, which was already being made, and one for the last.
    expect(model.mock.calls.length).toBeLessThanOrEqual(3)
  }, 20000)

  test('a file that is not there is said, and nothing is invented', async () => {
    const { bench: desk, files, run, settled, undo } = bench()
    await desk.collect(HERE)
    await settled()
    run(removeSurroundings())
    await settled()
    files.clear()
    undo()
    await settled()
    expect(desk.state.get()).toMatchObject({ extract: null, model: null })
    expect(desk.state.get().trouble).toMatch(/ne sont plus gardées/)
  })

  test('collected again after the file was lost, the building and the corrections stay', async () => {
    const { bench: desk, files, run, settled, undo, project } = bench()
    await desk.collect(HERE)
    for (const commands of [standAt([12, -4], null), giveZero(30), hide(project().settings.around!, ['n1', 'oak'])]) expect(run(commands)).toBeNull()
    run(removeSurroundings())
    await settled()
    files.clear()
    undo()
    await settled()
    expect(desk.state.get().trouble).not.toBeNull()
    // The new maps name one neighbour differently: what was changed of it has nothing left to change, and the architect is told.
    expect(await desk.collect(HERE)).toBe('Un de vos changements ne retrouve pas son voisin ou son arbre sur les nouvelles cartes : il est retiré.')
    await settled()
    expect(desk.state.get().trouble).toBeNull()
    expect(project().settings.around).toMatchObject({ at: [12, -4], zero: given(30), corrections: { oak: { hidden: true } } })
    expect(project().settings.around!.corrections).not.toHaveProperty('n1')
    // The sentence waits beside the surroundings until it is read, whatever window was closed meanwhile.
    expect(desk.state.get().note).toMatch(/^Un de vos changements ne retrouve pas/)
    desk.acknowledge()
    expect(desk.state.get().note).toBeNull()
  }, 20000)

  test('a file that could not be read is read again on request', async () => {
    const { bench: desk, files, run, settled, undo, project } = bench()
    await desk.collect(HERE)
    const [[id, file]] = [...files] as [[string, Blob]]
    run(removeSurroundings())
    await settled()
    files.clear()
    undo()
    await settled()
    files.set(id, file)
    desk.retry()
    await settled()
    expect(desk.state.get()).toMatchObject({ trouble: null, extract: { id: project().settings.around!.extract } })
  })

  test('the address that was searched stays with the place, for the sun study', async () => {
    const { bench: desk, project } = bench()
    await desk.collect({ ...HERE, label: 'Grand-Place 1, 1000 Bruxelles' })
    expect(project().settings.location).toEqual({ ...HERE.at, name: 'Grand-Place 1, 1000 Bruxelles' })
    await desk.collect(THERE)
    expect(project().settings.location).toEqual(THERE.at)
  })

  test('the 3D buildings of Brussels are only asked for who is signed in', async () => {
    const signed = bench({ relay: '/api/around' })
    await signed.bench.collect(HERE)
    expect(signed.relays).toEqual(['https://archi.test/api/around'])
    await signed.bench.collect(HERE, { isSimple: true })
    expect(signed.relays[1]).toBeNull()
    const alone = bench()
    expect(alone.bench.hasRealVolumes()).toBe(false)
    await alone.bench.collect(HERE)
    expect(alone.relays).toEqual([null])
  })
})

test('the 3D view gets each neighbourhood once, with the credits to write on its images, and again when it starts anew', async () => {
  const { bench: desk, run, settled, undo } = bench()
  const shown: Array<[boolean, string]> = []
  const viewer = () => ({ setSurroundings: (model: AroundModel | null, credit: string) => void shown.push([model !== null, credit]) }) as Viewer
  let give: (viewer: Viewer) => void = () => undefined
  const hide = showIn({ onViewer(listener) { give = listener; return () => undefined } }, desk)
  give(viewer())
  await desk.collect(HERE)
  await settled()
  // Level 0,00 is not known yet: there is nothing to show, and nothing to write.
  expect(shown).toEqual([])
  run(giveZero(30))
  await settled()
  const credit = "Alentours : © les contributeurs d'OpenStreetMap (openstreetmap.org/copyright), Mapterhorn et ses sources"
  expect(shown).toEqual([[true, credit]])
  // The graphics card was lost, and the view made again.
  give(viewer())
  expect(shown.at(-1)).toEqual([true, credit])
  expect(shown).toHaveLength(2)
  run(removeSurroundings())
  await settled()
  expect(shown.at(-1)![0]).toBe(false)
  undo()
  await settled()
  expect(shown.at(-1)).toEqual([true, credit])
  hide()
}, 20000)
