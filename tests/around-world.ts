import { gzipSync } from 'node:zlib'
import { Writer } from '../src/around/read/bytes'
import type { Ask } from '../src/around/read/net'

/** An invented map of the world, in the format of the real one: every tile of a theme is the same. */
export interface Shown {
  layer: string
  kind: 1 | 2 | 3
  /** In sixteenths of a tile, from its north-west corner. */
  places: Array<[number, number]>
  properties: Record<string, string | number>
}

const numbers = (values: number[]) => values.reduce((out, value) => (out.number(value), out), new Writer()).done()
const join = (parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts))
const signed = (value: number) => (value < 0 ? -value * 2 - 1 : value * 2)
const text = (value: string) => new TextEncoder().encode(value)
const block = (number: number, content: Uint8Array) => {
  const out = new Writer()
  out.number(number * 8 + 2)
  out.block(content)
  return out.done()
}

function tileOf(things: readonly Shown[]): Uint8Array {
  const layers = [...new Set(things.map(({ layer }) => layer))]
  return join(layers.map((layer) => {
    const own = things.filter((one) => one.layer === layer)
    const pairs = own.flatMap(({ properties }) => Object.entries(properties))
    let pair = 0
    return block(3, join([
      block(1, text(layer)),
      ...own.map(({ kind, places, properties }) => {
        const steps = places.map(([x, y], i) => [x - (places[i - 1]?.[0] ?? 0), y - (places[i - 1]?.[1] ?? 0)].map(signed))
        const shape = [9, ...steps[0]!, ...(places.length > 1 ? [(places.length - 1) * 8 + 2, ...steps.slice(1).flat()] : []), ...(kind === 3 ? [15] : [])]
        const tags = Object.keys(properties).flatMap(() => [pair, pair++])
        return block(2, join([block(2, numbers(tags)), numbers([3 * 8, kind]), block(4, numbers(shape))]))
      }),
      ...pairs.map(([key]) => block(3, text(key))),
      ...pairs.map(([, value]) => block(4, typeof value === 'string' ? block(1, text(value)) : numbers([6 * 8, signed(value)]))),
      numbers([5 * 8, 16]),
    ]))
  }))
}

/** One archive whose only entry stands for every number up to the last one of zoom 14. */
function archiveOf(things: readonly Shown[]): Uint8Array {
  const tile = gzipSync(tileOf(things))
  const list = gzipSync(numbers([1, 0, (4 ** 15 - 1) / 3, tile.length, 1]))
  const head = Buffer.alloc(127)
  for (const [at, value] of [[8, 127], [16, list.length], [40, 20_000], [56, 21_000]] as const) head.writeBigUInt64LE(BigInt(value), at)
  const file = Buffer.alloc(21_000 + tile.length)
  for (const [at, bytes] of [[0, head], [127, list], [21_000, tile]] as const) bytes.copy(file, at)
  return new Uint8Array(file)
}

/** The service that gives it, and what it was asked. */
export function world(themes: Record<string, readonly Shown[]>): { ask: Ask; asked: string[] } {
  const asked: string[] = []
  const files = new Map(Object.entries(themes).map(([theme, things]) => [theme, archiveOf(things)]))
  const ask: Ask = async (url, init) => {
    asked.push(url)
    if (url.endsWith('catalog.json')) return Response.json({ latest: '2026-12-16.0' })
    const file = files.get(/([a-z]+)\.pmtiles$/.exec(url)?.[1] ?? '')
    const [, first, last] = /^bytes=(\d+)-(\d+)$/.exec(init?.headers?.Range ?? '') ?? []
    return file ? new Response(file.slice(Number(first), Number(last) + 1), { status: 206 }) : new Response(null, { status: 404 })
  }
  return { ask, asked }
}
