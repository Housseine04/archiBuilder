import type { Darkroom } from './types'
import type { About, Asks, FromWorker, ToWorker } from './worker/messages'

/** A worker that has nothing to do gives its memory back after this time, in milliseconds. */
const REST = 20_000

interface Waiting {
  resolve(answer: unknown): void
  reject(error: Error): void
}

/** The page's side of the worker. It starts with the first question. */
export function createDarkroom(): Darkroom {
  const waiting = new Map<number, Waiting>()
  const keys = new WeakMap<Blob, number>()
  let worker: Worker | null = null
  let count = 0
  let timer = 0

  const keyOf = (file: Blob) => {
    const key = keys.get(file) ?? ++count
    keys.set(file, key)
    return key
  }

  function stop() {
    clearTimeout(timer)
    worker?.terminate()
    worker = null
    for (const { reject } of waiting.values()) reject(new Error("La préparation de l'image s'est arrêtée. Réessayez, ou prenez une image plus petite."))
    waiting.clear()
  }

  function start() {
    const made = new Worker(new URL('./worker/worker.ts', import.meta.url), { type: 'module' })
    made.addEventListener('message', ({ data }: MessageEvent<FromWorker>) => {
      const asked = waiting.get(data.number)
      if (!asked) return
      waiting.delete(data.number)
      if ('reason' in data) asked.reject(new Error(data.reason))
      else asked.resolve(data.answer)
      if (waiting.size === 0) timer = window.setTimeout(stop, REST)
    })
    made.addEventListener('error', () => { if (made === worker) stop() })
    return made
  }

  const ask = <K extends About>(about: K, what: Asks[K]['ask']) => new Promise<Asks[K]['answer']>((resolve, reject) => {
    clearTimeout(timer)
    worker ??= start()
    const number = ++count
    waiting.set(number, { resolve: resolve as Waiting['resolve'], reject })
    worker.postMessage({ number, about, what } as ToWorker)
  })

  return {
    pages: (file) => ask('pages', { file }),
    look: (file, page) => ask('look', { file, key: keyOf(file), page }),
    straighten: (file, source, most) => ask('straighten', { file, key: keyOf(file), source, most }),
    sharpen: (file, source, whole, part, scale) => ask('sharpen', { file, key: keyOf(file), source, whole, part, scale }),
    dispose: stop,
  }
}
