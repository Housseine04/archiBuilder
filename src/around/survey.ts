import type { ChartTile } from './chart'
import type { Order } from './collect'
import { MapTrouble, NoRealVolumes } from './read/net'
import type { Tile } from './read/tiles'
import type { AroundModel, Extract, ModelOrder } from './types'

/** What can be asked to the worker of the surroundings, and what it answers. */
export interface SurveyAsks {
  collect: { ask: Order; answer: { extract: Extract; file: Blob } }
  open: { ask: Blob; answer: Extract }
  /** Null when level 0.00 has no height yet, or when another extract is open. */
  model: { ask: ModelOrder; answer: AroundModel | null }
  chart: { ask: Tile; answer: ChartTile }
}

export type ToSurvey = { [K in keyof SurveyAsks]: { kind: K; number: number; what: SurveyAsks[K]['ask'] } }[keyof SurveyAsks] | { kind: 'stop'; number: number }
export type FromSurvey = { kind: 'answer'; number: number; answer: unknown } | { kind: 'progress'; number: number; share: number } | { kind: 'failure'; number: number; reason: string; isWithoutVolumes: boolean }

/** The page's side of the worker. One extract is open at a time: the last one that was collected or opened. */
export interface Survey {
  /** Asks the maps. The file is what has to be kept beside the project. A failure says why, in French: `NoRealVolumes` when simpler ones would do. */
  collect(order: Order, options?: { progress?: (share: number) => void; signal?: AbortSignal }): Promise<{ extract: Extract; file: Blob }>
  open(file: Blob): Promise<Extract>
  model(order: ModelOrder): Promise<AroundModel | null>
  /** One square of the plan for the pin, asked from the map of the world. */
  chart(tile: Tile): Promise<ChartTile>
  dispose(): void
}

interface Waiting {
  resolve(answer: unknown): void
  reject(error: Error): void
  progress?: ((share: number) => void) | undefined
}

export function createSurvey(): Survey {
  const waiting = new Map<number, Waiting>()
  let count = 0
  let started: Worker | null = null

  /** Nothing runs for a project without surroundings. */
  function start(): Worker {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('message', ({ data }: MessageEvent<FromSurvey>) => {
      const asked = waiting.get(data.number)
      if (data.kind === 'progress') return asked?.progress?.(data.share)
      waiting.delete(data.number)
      if (data.kind === 'answer') asked?.resolve(data.answer)
      else asked?.reject(new (data.isWithoutVolumes ? NoRealVolumes : MapTrouble)(data.reason))
    })
    worker.addEventListener('error', () => {
      for (const { reject } of waiting.values()) reject(new Error("Le calcul des alentours s'est arrêté. Rechargez la page."))
      waiting.clear()
    })
    return worker
  }

  function ask<K extends keyof SurveyAsks>(kind: K, what: SurveyAsks[K]['ask'], progress?: (share: number) => void, signal?: AbortSignal): Promise<SurveyAsks[K]['answer']> {
    const worker = (started ??= start())
    const number = ++count
    signal?.addEventListener('abort', () => worker.postMessage({ kind: 'stop', number } satisfies ToSurvey), { once: true })
    return new Promise((resolve, reject) => {
      waiting.set(number, { resolve: resolve as Waiting['resolve'], reject, progress })
      worker.postMessage({ kind, number, what })
    })
  }

  return {
    collect: (order, { progress, signal } = {}) => ask('collect', order, progress, signal),
    open: (file) => ask('open', file),
    model: (order) => ask('model', order),
    chart: (tile) => ask('chart', tile),
    dispose: () => started?.terminate(),
  }
}
