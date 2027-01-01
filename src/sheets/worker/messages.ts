import type { Look, Part, Size, Source, Straight } from '../types'

/** What can be asked to the worker, and what it answers. `key` is the same for the same file, which is then read once. */
export interface Asks {
  pages: { ask: { file: Blob }; answer: number }
  look: { ask: { file: Blob; key: number; page: number }; answer: Look }
  straighten: { ask: { file: Blob; key: number; source: Source; most: number }; answer: Straight }
  sharpen: { ask: { file: Blob; key: number; source: Source; whole: Size; part: Part; scale: number }; answer: ImageBitmap }
}

export type About = keyof Asks

export type ToWorker = { [K in About]: { number: number; about: K; what: Asks[K]['ask'] } }[About]

export type FromWorker = { number: number; answer: unknown } | { number: number; reason: string }
