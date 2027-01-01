import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createEngine } from '../src/app/engine'
import type { FromWorker, ToWorker } from '../src/app/worker/messages'
import { sampleVilla } from '../src/samples/villa'

/** A worker of which the test says what it answers. */
class Made {
  static all: Made[] = []
  readonly got: ToWorker[] = []
  isEnded = false
  private listen: (event: { data: FromWorker }) => void = () => undefined
  constructor() { Made.all.push(this) }
  addEventListener(name: string, listener: (event: { data: FromWorker }) => void) { if (name === 'message') this.listen = listener }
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
