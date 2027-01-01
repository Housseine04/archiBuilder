import type { Id, Project } from '../core/types'
import type { Land } from '../ground/land'
import type { Shape } from '../shapes'
import type { About, AskMessage, Asks, FromWorker, ToWorker } from './worker/messages'

/** The page's side of the worker. */
export interface Engine {
  /** Makes the volumes that differ from those of the project before. */
  update(project: Project): void
  ask<K extends About>(about: K, what: Asks[K]['ask']): Promise<Asks[K]['answer']>
  /** After it stopped: a new worker makes everything again and answers what was still asked. */
  restart(project: Project): void
  dispose(): void
}

interface Listeners {
  shapes(shapes: Map<Id, Shape | null>): void
  /** The ground is another one. Null: a flat one is enough. */
  land(land: Land | null): void
  /** The worker stopped, or could not start. */
  stopped(): void
}

interface Waiting {
  message: AskMessage
  resolve(answer: unknown): void
  reject(error: Error): void
}

export function createEngine({ shapes, land, stopped }: Listeners): Engine {
  const waiting = new Map<number, Waiting>()
  let count = 0
  let worker = start()
  /** While the worker makes volumes, the changes that follow are gathered into one. */
  let isMaking = false
  let next: Project | null = null
  /** Asked about a project that still has to be sent. */
  let later: AskMessage[] = []

  function start(): Worker {
    const made = new Worker(new URL('./worker/worker.ts', import.meta.url), { type: 'module' })
    made.addEventListener('message', ({ data }: MessageEvent<FromWorker>) => receive(data))
    made.addEventListener('error', () => { if (made === worker) stop() })
    return made
  }

  function stop() {
    worker.terminate()
    stopped()
  }

  function receive(message: FromWorker) {
    if (message.kind === 'shapes') {
      isMaking = false
      shapes(message.shapes)
      if (next) {
        send(next)
        next = null
        later.forEach(post)
        later = []
      }
      return
    }
    if (message.kind === 'land') return land(message.land)
    // Without a number it is the building itself that could not be made.
    if (message.number === null) return stop()
    const asked = waiting.get(message.number)
    waiting.delete(message.number)
    if (message.kind === 'answer') asked?.resolve(message.answer)
    else asked?.reject(new Error(message.reason))
  }

  const post = (message: ToWorker) => worker.postMessage(message)

  function send(project: Project) {
    isMaking = true
    post({ kind: 'project', project })
  }

  return {
    update(project) {
      if (isMaking) next = project
      else send(project)
    },
    ask: (about, what) => new Promise((resolve, reject) => {
      const message = { kind: 'ask', number: ++count, about, what } as AskMessage
      waiting.set(message.number, { message, resolve: resolve as Waiting['resolve'], reject })
      if (next) later.push(message)
      else post(message)
    }),
    restart(project) {
      worker.terminate()
      worker = start()
      next = null
      later = []
      send(project)
      for (const { message } of waiting.values()) post(message)
    },
    dispose: () => worker.terminate(),
  }
}
