import { beforeEach, expect, test, vi } from 'vitest'
import { followUpdates } from '../src/online/offline/update'

/** One version of the service worker, as the page sees it. */
class Worker extends EventTarget {
  state: ServiceWorkerState = 'installing'
  told: unknown[] = []
  postMessage = (message: unknown) => { this.told.push(message) }
  become(state: ServiceWorkerState) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
}

class Registration extends EventTarget {
  installing: Worker | null = null
  waiting: Worker | null = null
  updates = 0
  update = async () => { this.updates++ }
}

class Container extends EventTarget {
  controller: Worker | null = null
  registration = new Registration()
  register = async () => this.registration
  /** Another version is found, and its files are fetched. */
  async find(worker: Worker) {
    this.registration.installing = worker
    this.registration.dispatchEvent(new Event('updatefound'))
    await null
  }
  installed(worker: Worker) {
    this.registration.installing = null
    this.registration.waiting = worker
    worker.become('installed')
  }
  control(worker: Worker) {
    this.registration.waiting = null
    this.controller = worker
    this.dispatchEvent(new Event('controllerchange'))
  }
}

const HOUR = 60 * 60 * 1000
let container: Container
let page: EventTarget & { hidden: boolean }
let clock = 0
let order: string[]

const follow = (settle = async () => { order.push('kept') }) => followUpdates('sw.js', settle, {
  container: container as never, page: page as never, reload: () => order.push('loaded'), now: () => clock,
})
const soon = () => new Promise((resolve) => setTimeout(resolve))

beforeEach(() => {
  container = new Container()
  page = Object.assign(new EventTarget(), { hidden: false })
  clock = 0
  order = []
})

test('the first visit says nothing: its version is the only one', async () => {
  const update = follow()
  await soon()
  const first = new Worker()
  await container.find(first)
  container.installed(first)
  container.control(first)
  expect(update.state.get().isReady).toBe(false)
})

test('a newer version is announced once it is complete, and loaded only when asked, after every change is kept', async () => {
  container.controller = new Worker()
  const update = follow()
  await soon()
  const next = new Worker()
  await container.find(next)
  expect(update.state.get().isReady).toBe(false)
  container.installed(next)
  expect(update.state.get().isReady).toBe(true)
  expect([order, next.told]).toEqual([[], []])

  await update.take()
  expect([order, next.told]).toEqual([['kept'], ['take-over']])
  container.control(next)
  expect(order).toEqual(['kept', 'loaded'])
})

test('a change that cannot be kept stops the update', async () => {
  container.controller = new Worker()
  const update = follow(() => Promise.reject(new Error('refused')))
  await soon()
  const next = new Worker()
  container.installed(next)
  await expect(update.take()).rejects.toThrow()
  expect([order, next.told]).toEqual([[], []])
})

test('when another tab takes the new version, this one goes on with its own and says so', async () => {
  container.controller = new Worker()
  const update = follow()
  await soon()
  container.control(new Worker())
  expect([order, update.state.get().isReady]).toEqual([[], true])
  await update.take()
  expect(order).toEqual(['kept', 'loaded'])
})

test('a version that was waiting since the last visit is announced at once', async () => {
  container.controller = new Worker()
  container.registration.waiting = new Worker()
  const update = follow()
  await soon()
  expect(update.state.get().isReady).toBe(true)
})

test('an app left open for days looks for a newer version when it comes back in front', async () => {
  container.controller = new Worker()
  follow()
  await soon()
  const back = () => page.dispatchEvent(new Event('visibilitychange'))
  clock = HOUR / 4
  back()
  expect(container.registration.updates).toBe(0)
  clock = HOUR
  back()
  back()
  expect(container.registration.updates).toBe(1)
})

test('asked to, it looks for a newer version at once, and the return in front waits again from then', async () => {
  container.controller = new Worker()
  const update = follow()
  await soon()
  const back = () => page.dispatchEvent(new Event('visibilitychange'))
  clock = HOUR / 4
  update.look()
  expect(container.registration.updates).toBe(1)
  clock = HOUR / 2
  back()
  expect(container.registration.updates).toBe(1)
  clock = HOUR
  back()
  expect(container.registration.updates).toBe(2)
})

test('a version that never takes over does not block the page', async () => {
  vi.useFakeTimers()
  container.controller = new Worker()
  container.registration.waiting = new Worker()
  const update = follow()
  await vi.advanceTimersByTimeAsync(0)
  await update.take()
  expect(order).toEqual(['kept'])
  await vi.advanceTimersByTimeAsync(10_000)
  expect(order).toEqual(['kept', 'loaded'])
  vi.useRealTimers()
})
