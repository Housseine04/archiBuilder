import type { Id, Project } from '../core/types'
import type { Land } from '../ground/types'
import type { Shape } from '../shapes'
import { PAUSE, tellMissing, TRIES } from './missing'
import type { About, AskMessage, Asks, FromWorker, MapHeights, ToWorker } from './worker/messages'

/** The page's side of the worker. */
export interface Engine {
  /** Makes the volumes that differ from those of the project before. */
  update(project: Project): void
  /** What the maps say of the ground, for the land to which the architect gave no height. */
  setHeights(heights: MapHeights | null): void
  ask<K extends About>(about: K, what: Asks[K]['ask']): Promise<Asks[K]['answer']>
  /** After it stopped: a new worker makes everything again and answers what was still asked. */
  restart(project: Project): void
  dispose(): void
}

interface Listeners {
  shapes(shapes: Map<Id, Shape | null>): void
  /** The ground is another one. Null: a flat one is enough. */
  land(land: Land | null): void
  /** The worker stopped, or could not start, however often its files were asked. */
  stopped(): void
}

interface Waiting {
  message: AskMessage
  resolve(answer: unknown): void
  reject(error: Error): void
}

/** In seconds. A drawing takes a few of them at most: after this time without a word, the worker is lost in something without end. */
const PATIENCE = 120

/** `isLooking`: the page only shows the project, as for a client: nothing is loaded for the files that it never makes. */
export function createEngine({ shapes, land, stopped }: Listeners, isLooking = false): Engine {
  const waiting = new Map<number, Waiting>()
  let count = 0
  let worker = start()
  /** While the worker makes volumes, the changes that follow are gathered into one. */
  let isMaking = false
  let next: Project | null = null
  let heights: MapHeights | null = null
  /** Asked about a project that still has to be sent. */
  let later: AskMessage[] = []
  let timer: ReturnType<typeof setInterval> | undefined
  /** Its first word comes after its files, which a slow connection can take long to bring. */
  let isLoaded = false
  let sent: Project | null = null
  let tries = 0
  let pausing: ReturnType<typeof setTimeout> | undefined

  function start(): Worker {
    const made = new Worker(new URL('./worker/worker.ts', import.meta.url), { type: 'module' })
    made.addEventListener('message', ({ data }: MessageEvent<FromWorker>) => receive(data))
    made.addEventListener('error', () => {
      if (made !== worker) return
      if (isLoaded) stop()
      else miss()
    })
    return made
  }

  function end() {
    clearTimeout(pausing)
    isLoaded = false
    attend()
    worker.terminate()
  }

  function stop() {
    end()
    stopped()
  }

  /** One of its files was refused, as for some seconds after a new version was put online. */
  function miss() {
    end()
    tellMissing()
    if (tries === TRIES) return stopped()
    tries++
    pausing = setTimeout(() => {
      const project = next ?? sent
      if (project) restart(project)
      else worker = start()
    }, PAUSE)
  }

  /** Counts from now, as long as something is expected. A page that sleeps does not count. */
  function attend() {
    clearInterval(timer)
    timer = undefined
    if (!isLoaded || (!isMaking && waiting.size === 0)) return
    let seconds = 0
    timer = setInterval(() => { if (++seconds === PATIENCE) giveUp() }, 1000)
  }

  /** What takes so long is not asked again after the restart: everything else waits behind it. */
  function giveUp() {
    const [first] = waiting
    if (!isMaking && first) {
      waiting.delete(first[0])
      first[1].reject(new Error('Ce calcul est trop long.'))
    }
    stop()
  }

  function receive(message: FromWorker) {
    isLoaded = true
    take(message)
    attend()
  }

  function take(message: FromWorker) {
    if (message.kind === 'missing') return miss()
    if (message.kind === 'shapes') {
      isMaking = false
      tries = 0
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

  function post(message: ToWorker) {
    worker.postMessage(message)
    if (timer === undefined) attend()
  }

  function send(project: Project) {
    sent = project
    isMaking = true
    post({ kind: 'project', project, isLooking })
  }

  function restart(project: Project) {
    end()
    worker = start()
    next = null
    later = []
    if (heights) post({ kind: 'heights', heights })
    send(project)
    for (const { message } of waiting.values()) post(message)
  }

  return {
    update(project) {
      if (isMaking) next = project
      else send(project)
    },
    setHeights(given) {
      heights = given
      post({ kind: 'heights', heights })
    },
    ask: (about, what) => new Promise((resolve, reject) => {
      const message = { kind: 'ask', number: ++count, about, what } as AskMessage
      waiting.set(message.number, { message, resolve: resolve as Waiting['resolve'], reject })
      if (next) later.push(message)
      else post(message)
    }),
    restart(project) {
      // Its files never came: this page may be the one of a version that is gone.
      if (tries === TRIES && navigator.onLine) return location.reload()
      tries = 0
      restart(project)
    },
    dispose: end,
  }
}
