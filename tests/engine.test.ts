import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createEngine } from '../src/app/engine'
import { createGuestDesk } from '../src/app/online/desk'
import type { FromWorker, ToWorker } from '../src/app/worker/messages'
import { sampleVilla } from '../src/samples/villa'

/** A worker of which the test says what it answers. */
class Made {
  static all: Made[] = []
  readonly got: ToWorker[] = []
  isEnded = false
  private listen: (event: { data: FromWorker }) => void = () => undefined
  /** What the browser says when it cannot have the file of the worker. */
  refuse: () => void = () => undefined
  constructor() { Made.all.push(this) }
  addEventListener(name: string, listener: (event: { data: FromWorker }) => void) {
    if (name === 'message') this.listen = listener
    if (name === 'error') this.refuse = listener as () => void
  }
  postMessage(message: ToWorker) { this.got.push(message) }
  terminate() { this.isEnded = true }
  says(data: FromWorker) { this.listen({ data }) }
}

beforeEach(() => {
  Made.all = []
  vi.useFakeTimers()
  vi.stubGlobal('Worker', Made)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const MINUTE = 60_000
const shapes: FromWorker = { kind: 'shapes', shapes: new Map() }

function started() {
  const stopped = vi.fn()
  const engine = createEngine({ shapes: () => undefined, land: () => undefined, stopped })
  engine.update(sampleVilla())
  return { engine, stopped, worker: () => Made.all.at(-1)! }
}

test('a drawing that never comes does not hold back the others: after two minutes the app says so, and goes on without it', async () => {
  const { engine, stopped, worker } = started()
  worker().says(shapes)
  const answers: string[] = []
  const ask = (id: 'plan:a' | 'plan:b') => engine.ask('sheet', { id }).then(() => answers.push(id), (error: Error) => answers.push(`${id} ${error.message}`))
  const both = [ask('plan:a'), ask('plan:b')]
  vi.advanceTimersByTime(1.9 * MINUTE)
  expect([stopped.mock.calls.length, worker().isEnded]).toEqual([0, false])
  vi.advanceTimersByTime(0.2 * MINUTE)
  expect([stopped.mock.calls.length, worker().isEnded]).toEqual([1, true])

  // « Réessayer »
  engine.restart(sampleVilla())
  expect(worker().got.map((message) => (message.kind === 'ask' ? message.what : message.kind))).toEqual(['project', { id: 'plan:b' }])
  worker().says(shapes)
  const asked = worker().got.find((message) => message.kind === 'ask')!
  worker().says({ kind: 'answer', number: asked.kind === 'ask' ? asked.number : 0, answer: null })
  await Promise.all(both)
  expect(answers).toEqual(['plan:a Ce calcul est trop long.', 'plan:b'])
})

test('a new worker gets the heights of the maps again, before the project', () => {
  const { engine, worker } = started()
  const heights = { id: 'town', relief: { reach: 5, step: 5, across: 3, heights: new Float64Array(9) } }
  engine.setHeights(heights)
  engine.restart(sampleVilla())
  expect(worker().got.map(({ kind }) => kind)).toEqual(['heights', 'project'])
  engine.setHeights(null)
  engine.restart(sampleVilla())
  expect(worker().got.map(({ kind }) => kind)).toEqual(['project'])
})

test('ten drawings that take a minute each are waited for', () => {
  const { engine, stopped, worker } = started()
  worker().says(shapes)
  for (let i = 0; i < 10; i++) void engine.ask('sheet', { id: `plan:${i}` })
  for (let number = 1; number <= 10; number++) {
    vi.advanceTimersByTime(MINUTE)
    worker().says({ kind: 'answer', number, answer: null })
  }
  vi.advanceTimersByTime(60 * MINUTE)
  expect(stopped).not.toHaveBeenCalled()
})

test('the files of the worker can take long on a slow connection', () => {
  const { engine, stopped } = started()
  void engine.ask('sheet', { id: 'plan:a' })
  vi.advanceTimersByTime(10 * MINUTE)
  expect(stopped).not.toHaveBeenCalled()
})

test('files that are refused for a moment are asked again, and nothing that was asked meanwhile is lost', async () => {
  const told = vi.fn()
  vi.stubGlobal('window', { dispatchEvent: told })
  const { engine, stopped, worker } = started()
  const answer = engine.ask('map', { storey: 'ground' })
  worker().refuse()
  vi.advanceTimersByTime(3000)
  // The geometry library this time, which the worker asks for itself.
  worker().says({ kind: 'missing' })
  vi.advanceTimersByTime(3000)
  expect([Made.all.length, told.mock.calls.length, stopped.mock.calls.length]).toEqual([3, 2, 0])
  expect(worker().got.map(({ kind }) => kind)).toEqual(['project', 'ask'])
  worker().says(shapes)
  worker().says({ kind: 'answer', number: 1, answer: null })
  expect(await answer).toBeNull()

  // Later on it starts anew, as often as the first time, and then says that it cannot.
  engine.restart(sampleVilla())
  for (let n = 0; n < 6; n++) {
    expect(stopped).not.toHaveBeenCalled()
    worker().refuse()
    vi.advanceTimersByTime(3000)
  }
  expect([Made.all.length, stopped.mock.calls.length]).toEqual([9, 1])
})

test('the page of a client says that it only looks, so that the worker loads nothing to make files', () => {
  const { worker } = started()
  expect(worker().got).toMatchObject([{ kind: 'project', isLooking: false }])
  const desk = createGuestDesk({ title: 'Votre maison', project: sampleVilla(), views: [] })
  expect(worker().got).toMatchObject([{ kind: 'project', isLooking: true }])
  desk.dispose()
})
