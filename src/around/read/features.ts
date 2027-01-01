import type { Point } from '../../core/types'
import { signedArea, type Polygon } from '../../plan/polygon'
import { Bytes } from './bytes'

/** Something drawn in a vector tile. Places are parts of the tile, from its north-west corner. */
export interface Feature {
  properties: Record<string, string | number | boolean>
  kind: 'point' | 'line' | 'area'
  parts: Point[][]
}

const KINDS = ['point', 'point', 'line', 'area'] as const

/** What a vector tile (MVT, version 2) holds in some of its layers. */
export function featuresOf(data: Uint8Array, layers: readonly string[]): Map<string, Feature[]> {
  const found = new Map<string, Feature[]>()
  const tile = new Bytes(data)
  while (tile.hasMore) {
    const field = tile.number()
    if (field >> 3 !== 3) {
      skip(tile, field & 7)
      continue
    }
    const layer = tile.block()
    const name = nameOf(layer)
    if (layers.includes(name)) found.set(name, layerOf(layer))
  }
  return found
}

function skip(bytes: Bytes, type: number): void {
  if (type === 0) bytes.number()
  else if (type === 1) bytes.at += 8
  else if (type === 2) bytes.block()
  else bytes.at += 4
}

function nameOf(layer: Bytes): string {
  const bytes = new Bytes(layer.data, layer.at, layer.end)
  while (bytes.hasMore) {
    const field = bytes.number()
    if (field >> 3 === 1) return bytes.block().text()
    skip(bytes, field & 7)
  }
  return ''
}

function layerOf(layer: Bytes): Feature[] {
  const keys: string[] = []
  const values: Array<string | number | boolean> = []
  const raw: Bytes[] = []
  let extent = 4096
  while (layer.hasMore) {
    const field = layer.number()
    const number = field >> 3
    if (number === 2) raw.push(layer.block())
    else if (number === 3) keys.push(layer.block().text())
    else if (number === 4) values.push(valueOf(layer.block()))
    else if (number === 5) extent = layer.number()
    else skip(layer, field & 7)
  }
  return raw.map((bytes) => featureOf(bytes, keys, values, extent))
}

function valueOf(bytes: Bytes): string | number | boolean {
  const number = bytes.number() >> 3
  const view = new DataView(bytes.data.buffer, bytes.data.byteOffset)
  if (number === 1) return bytes.block().text()
  if (number === 2) return view.getFloat32(bytes.at, true)
  if (number === 3) return view.getFloat64(bytes.at, true)
  if (number === 6) return bytes.signed()
  return number === 7 ? bytes.number() === 1 : bytes.number()
}

function featureOf(bytes: Bytes, keys: string[], values: Array<string | number | boolean>, extent: number): Feature {
  const properties: Feature['properties'] = {}
  let kind: Feature['kind'] = 'point'
  let parts: Point[][] = []
  while (bytes.hasMore) {
    const field = bytes.number()
    const number = field >> 3
    if (number === 2) {
      const tags = bytes.block()
      while (tags.hasMore) {
        const key = keys[tags.number()]!
        properties[key] = values[tags.number()]!
      }
    } else if (number === 3) kind = KINDS[bytes.number()] ?? 'point'
    else if (number === 4) parts = partsOf(bytes.block(), extent)
    else skip(bytes, field & 7)
  }
  return { properties, kind, parts }
}

/** Moves and lines, each written from the place before. */
function partsOf(bytes: Bytes, extent: number): Point[][] {
  const parts: Point[][] = []
  let [x, y] = [0, 0]
  while (bytes.hasMore) {
    const order = bytes.number()
    const [what, count] = [order & 7, order >> 3]
    if (what === 7) continue
    for (let i = 0; i < count; i++) {
      x += bytes.signed()
      y += bytes.signed()
      if (what === 1) parts.push([])
      parts.at(-1)!.push([x / extent, y / extent])
    }
  }
  return parts
}

/** The rings of an area whose y goes up: an outer one turns one way, its holes the other. */
export function polygonsOf(rings: readonly Point[][]): Polygon[] {
  const polygons: Polygon[] = []
  const sign = Math.sign(signedArea(rings[0] ?? []))
  for (const ring of rings) {
    const size = signedArea(ring)
    if (ring.length < 3 || size === 0) continue
    const turned = (size > 0) === (Math.sign(size) === sign) ? ring : [...ring].reverse()
    if (Math.sign(size) === sign) polygons.push({ outer: turned, holes: [] })
    else polygons.at(-1)?.holes.push(turned)
  }
  return polygons
}
