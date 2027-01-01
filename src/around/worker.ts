import { createChart } from './chart'
import { collect } from './collect'
import { readExtract, writeExtract } from './file'
import { makeModel } from './model'
import { NoRealVolumes, type Ask } from './read/net'
import { readPicture } from './read/picture'
import type { FromSurvey, SurveyAsks, ToSurvey } from './survey'
import type { AroundModel, Extract } from './types'

/** Everything about the surroundings that takes time happens here: asking the maps, reading them, and making the model. */

let extract: Extract | null = null
const stops = new Map<number, AbortController>()
const post = (message: FromSurvey, transfer: Transferable[] = []) => self.postMessage(message, { transfer })

const ask: Ask = (url, init) => fetch(url, { ...init, credentials: new URL(url).origin === self.location.origin ? 'same-origin' : 'omit', referrerPolicy: 'no-referrer' } as RequestInit)

const chart = createChart(ask)

const answers: { [K in keyof SurveyAsks]: (what: SurveyAsks[K]['ask'], number: number) => Promise<[SurveyAsks[K]['answer'], Transferable[]?]> } = {
  async collect(order, number) {
    const stop = new AbortController()
    stops.set(number, stop)
    extract = await collect(ask, readPicture, order, (share) => post({ kind: 'progress', number, share }), stop.signal)
    return [{ extract, file: await writeExtract(extract) }]
  },
  async open(file) {
    extract = await readExtract(file)
    return [extract]
  },
  async model(order) {
    if (extract?.id !== order.around.extract) return [null]
    const model = makeModel(extract, order)
    return [model, model ? buffersOf(model) : []]
  },
  async chart(tile) {
    const drawn = await chart(tile)
    return [drawn, Object.values(drawn.outlines).flatMap(({ points, starts }) => [points.buffer as ArrayBuffer, starts.buffer as ArrayBuffer])]
  },
}

const buffersOf = ({ standing, volumes, edges, crowns, relief, levels, ground }: AroundModel): Transferable[] =>
  [standing, ground.distances, levels.heights, ...[volumes, edges, crowns, relief].flatMap((part) => Object.values(part))].map(({ buffer }) => buffer as ArrayBuffer)

self.addEventListener('message', async ({ data }: MessageEvent<ToSurvey>) => {
  if (data.kind === 'stop') return stops.get(data.number)?.abort()
  const { kind, number, what } = data
  try {
    const [answer, transfer] = await (answers[kind] as (what: unknown, number: number) => Promise<[unknown, Transferable[]?]>)(what, number)
    post({ kind: 'answer', number, answer }, transfer)
  } catch (error) {
    post({ kind: 'failure', number, reason: error instanceof Error ? error.message : String(error), isWithoutVolumes: error instanceof NoRealVolumes })
  }
  stops.delete(number)
})
