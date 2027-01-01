import type { Globe } from '../frame'
import { Bytes } from './bytes'
import { part, unpacked, type Ask } from './net'

/** One tile of the usual square division of the world: 2^zoom columns and rows, from the north-west. */
export interface Tile {
  zoom: number
  column: number
  row: number
}

/** Place on the whole world drawn as a square of 1 × 1, from the north-west. */
export const toSquare = ({ latitude, longitude }: Globe): [number, number] => {
  const sine = Math.sin((latitude * Math.PI) / 180)
  return [(longitude + 180) / 360, 0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)]
}

export const fromSquare = ([x, y]: readonly [number, number]): Globe =>
  ({ longitude: x * 360 - 180, latitude: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI })

/** The tiles between two corners. */
export function tilesOver(northWest: Globe, southEast: Globe, zoom: number): Tile[] {
  const wide = 2 ** zoom
  const [left, top] = toSquare(northWest).map((v) => Math.floor(v * wide)) as [number, number]
  const [right, bottom] = toSquare(southEast).map((v) => Math.floor(v * wide)) as [number, number]
  const tiles: Tile[] = []
  for (let row = top; row <= bottom; row++) for (let column = left; column <= right; column++) tiles.push({ zoom, column, row })
  return tiles
}

/** The number of a tile in an archive: along a Hilbert curve, after all the tiles of the smaller zooms. */
export function numberOf({ zoom, column, row }: Tile): number {
  let [x, y] = [column, row]
  let number = (4 ** zoom - 1) / 3
  for (let side = 2 ** zoom / 2; side >= 1; side /= 2) {
    const [right, low] = [x >= side ? 1 : 0, y >= side ? 1 : 0]
    number += side * side * ((3 * right) ^ low)
    x -= right * side
    y -= low * side
    if (low === 0) {
      if (right === 1) [x, y] = [side - 1 - x, side - 1 - y]
      ;[x, y] = [y, x]
    }
  }
  return number
}

interface Entry {
  first: number
  /** How many tiles in a row share these bytes. None: another list follows there. */
  run: number
  from: number
  size: number
}

function entriesOf(data: Uint8Array): Entry[] {
  const bytes = new Bytes(data)
  const count = bytes.number()
  const entries = Array.from({ length: count }, (): Entry => ({ first: 0, run: 0, from: 0, size: 0 }))
  let first = 0
  for (const entry of entries) entry.first = first += bytes.number()
  for (const entry of entries) entry.run = bytes.number()
  for (const entry of entries) entry.size = bytes.number()
  entries.forEach((entry, i) => {
    const from = bytes.number()
    // Zero: right after the one before.
    entry.from = from === 0 && i > 0 ? entries[i - 1]!.from + entries[i - 1]!.size : from - 1
  })
  return entries
}

/** The beginning of every archive: its header, and always its first list. */
const HEAD = 16384

/** A tile archive (PMTiles, version 3) of hundreds of gigabytes that stays on its server: each tile takes a few small requests. */
export function openTiles(ask: Ask, url: string, signal?: AbortSignal) {
  let head: Promise<{ entries: Entry[]; lists: number; tiles: number }> | null = null
  const lists = new Map<number, Promise<Entry[]>>()

  const start = () => (head ??= (async () => {
    const bytes = await part(ask, url, 0, HEAD, signal)
    const view = new DataView(bytes.buffer)
    const long = (at: number) => Number(view.getBigUint64(at, true))
    const entries = entriesOf(await unpacked(bytes.slice(long(8), long(8) + long(16)), 'gzip'))
    return { entries, lists: long(40), tiles: long(56) }
  })())

  return {
    /** Null where the map has nothing. */
    async tile(tile: Tile): Promise<Uint8Array<ArrayBuffer> | null> {
      const { entries, lists: base, tiles } = await start()
      const number = numberOf(tile)
      for (let list = entries; ;) {
        const entry = list.findLast(({ first }) => first <= number)
        if (!entry || (entry.run > 0 && number >= entry.first + entry.run)) return null
        if (entry.run > 0) return unpacked(await part(ask, url, tiles + entry.from, entry.size, signal), 'gzip')
        const known = lists.get(entry.from) ?? part(ask, url, base + entry.from, entry.size, signal).then((bytes) => unpacked(bytes, 'gzip')).then(entriesOf)
        lists.set(entry.from, known)
        list = await known
      }
    },
  }
}
