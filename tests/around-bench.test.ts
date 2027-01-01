import { describe, expect, test, vi } from 'vitest'
import { createAroundBench, type AroundDesk } from '../src/app/around/bench'
import { createStore } from '../src/app/store'
import { giveZero, hide, removeSurroundings } from '../src/around/commands'
import { readExtract, writeExtract } from '../src/around/file'
import { makeModel } from '../src/around/model'
import type { Survey } from '../src/around/survey'
import type { Extract } from '../src/around/types'
import { createSession } from '../src/core'
import type { Command, Project } from '../src/core/types'
import { sampleVilla } from '../src/samples/villa'
import { box, given, neighbour, town, unknown } from './around-town'

/** The villa on a desk, with a survey that gives an invented town and does the work here instead of in a worker. */
function bench({ north = given(82) as Project['settings']['north'] } = {}) {
  const villa = sampleVilla()
  villa.settings.north = north
  const session = createSession(villa)
  const state = createStore({ project: session.project })
  const desk: AroundDesk = {
    state,
    run(label, commands) {
      const result = session.run(commands, { author: 'architect', label })
      state.set({ project: session.project })
      return result.ok ? null : result.reason
    },
  }
  const files = new Map<string, Blob>()
  let open: Extract | null = null
  let count = 0
  const model = vi.fn<Survey['model']>(async (order) => (open?.id === order.around.extract ? makeModel(open, order) : null))
  const survey: Survey = {
    async collect({ centre, id }) {
      open = town({ id, centre, neighbours: [neighbour(`n${++count}`, box(60, 60, 10, 10), { height: 9 })] })
      return { extract: open, file: await writeExtract(open) }
    },
    open: async (file) => (open = await readExtract(file)),
    model, chart: () => Promise.reject(new Error()), dispose: () => undefined,
  }
  const made = createAroundBench(desk, {
    read: async (id) => files.get(id), keep: async (id, file) => void files.set(id, file),
    keepOnly: async (id) => { for (const key of [...files.keys()]) if (key !== id) files.delete(key) },
  }, null, survey)
  return {
    bench: made, files, model, project: () => session.project,
    run: (commands: Command[]) => desk.run('Essai', commands),
    undo() {
      session.undo()
      state.set({ project: session.project })
    },
    settled: () => vi.waitFor(() => { if (made.state.get().isWorking) throw new Error('still working') }, { timeout: 15000 }),
  }
}

const HERE = { latitude: 50.85, longitude: 4.35 }
const THERE = { latitude: 51.05, longitude: 3.72 }

describe('the surroundings on the desk', () => {
  test('they are kept as one file, and shown once level 0,00 is answered', async () => {
    const { bench: desk, files, run, settled, project } = bench()
    await desk.collect(HERE)
    await settled()
    expect([...files.keys()]).toEqual([project().settings.around!.extract])
    expect(project().settings.location).toEqual(HERE)
    expect(desk.state.get().extract!.neighbours).toHaveLength(1)
    expect(desk.state.get().model).toBeNull()
    expect(run(giveZero(30))).toBeNull()
    await settled()
    expect(desk.state.get().model!.counts.measured).toBe(1)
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
    const { bench: desk, run, settled, model } = bench()
    await desk.collect(HERE)
    for (const height of [29, 29.5, 30]) run(giveZero(height))
    run(hide(['n1']))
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
    expect(desk.state.get().trouble).toMatch(/n'est pas sur cet appareil/)
  })
})
