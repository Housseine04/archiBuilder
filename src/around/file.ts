import type { Point } from '../core/types'
import type { Polygon } from '../plan/polygon'
import { EXTRACT_TYPE, PER_METRE } from './constants'
import { Bytes, Writer } from './read/bytes'
import { MapTrouble, packed, unpacked } from './read/net'
import { GROUND_KINDS, type Extract, type Neighbour } from './extract'

/**
 * One file for everything that the maps gave, kept beside the project. It begins with the facts in JSON, then every length
 * in whole centimetres, each written as the difference with the one before. All of it is compressed.
 */

type Head = Omit<Extract, 'relief' | 'neighbours' | 'trees' | 'grounds'> & {
  relief: { reach: number; step: number; across: number }
  neighbours: Array<Pick<Neighbour, 'id' | 'height' | 'storeys' | 'under'>>
  trees: Array<{ id: string; height: number | null }>
}

export async function writeExtract({ relief: { heights, ...relief }, neighbours, trees, grounds, ...facts }: Extract): Promise<Blob> {
  const out = new Writer()
  const head: Head = {
    ...facts, relief,
    neighbours: neighbours.map(({ id, height, storeys, under }) => ({ id, height: rounded(height), storeys, under })),
    trees: trees.map(({ id, height }) => ({ id, height })),
  }
  out.block(new TextEncoder().encode(JSON.stringify(head)))
  const lengths = (size: number) => {
    const last = Array.from({ length: size }, () => 0)
    return (...values: number[]) => values.forEach((value, i) => {
      const now = Math.round(value * PER_METRE)
      out.signed(now - last[i]!)
      last[i] = now
    })
  }
  const height = lengths(1)
  for (const one of heights) height(one)
  const spot = lengths(2)
  const ring = (points: readonly Point[]) => {
    out.number(points.length)
    for (const point of points) spot(...point)
  }
  const polygon = ({ outer, holes }: Polygon) => {
    out.number(holes.length)
    ring(outer)
    holes.forEach(ring)
  }
  const corner = lengths(3)
  for (const { footprint, volume } of neighbours) {
    out.number(footprint.length)
    footprint.forEach(polygon)
    out.number(volume?.points.length ?? 0)
    if (!volume) continue
    for (let i = 0; i < volume.points.length; i += 3) corner(volume.points[i]!, volume.points[i + 1]!, volume.points[i + 2]!)
    out.number(volume.faces.length)
    let last = 0
    for (const face of volume.faces) {
      out.number(face.length)
      for (const at of face) {
        out.signed(at - last)
        last = at
      }
    }
  }
  for (const { at } of trees) spot(...at)
  out.number(grounds.length)
  for (const { kind, area } of grounds) {
    out.number(GROUND_KINDS.indexOf(kind))
    polygon(area)
  }
  return new Blob([await packed(out.done())], { type: EXTRACT_TYPE })
}

const rounded = (height: number | null) => (height === null ? null : Math.round(height * PER_METRE) / PER_METRE)

/** The same file without some neighbours and trees, for who is not to know that they are there. */
export async function withoutThings(file: Blob, ids: ReadonlySet<string>): Promise<Blob> {
  const extract = await readExtract(file)
  return writeExtract({ ...extract, neighbours: extract.neighbours.filter(({ id }) => !ids.has(id)), trees: extract.trees.filter(({ id }) => !ids.has(id)) })
}

export async function readExtract(file: Blob): Promise<Extract> {
  const unreadable = () => new MapTrouble("Le fichier des alentours n'est pas lisible. Retirez les alentours, puis choisissez à nouveau le lieu.")
  const data = await file.arrayBuffer().then((bytes) => unpacked(new Uint8Array(bytes), 'gzip')).catch(() => { throw unreadable() })
  const bytes = new Bytes(data)
  const { relief, neighbours, trees, ...facts } = JSON.parse(bytes.block().text()) as Head
  if (facts.format !== 1) throw unreadable()
  const lengths = (size: number) => {
    const last = Array.from({ length: size }, () => 0)
    return () => last.map((before, i) => (last[i] = before + bytes.signed()) / PER_METRE)
  }
  const many = <T>(count: number, one: () => T): T[] => Array.from({ length: count }, one)
  const height = lengths(1)
  const heights = new Float64Array(relief.across ** 2)
  for (let i = 0; i < heights.length; i++) heights[i] = height()[0]!
  const spot = lengths(2) as () => [number, number]
  const ring = () => many(bytes.number(), spot)
  const polygon = (): Polygon => {
    const count = bytes.number()
    return { outer: ring(), holes: many(count, ring) }
  }
  const corner = lengths(3)
  return {
    ...facts,
    relief: { ...relief, heights },
    neighbours: neighbours.map((one): Neighbour => {
      const footprint = many(bytes.number(), polygon)
      const size = bytes.number()
      if (size === 0) return { ...one, footprint, volume: null }
      const points = new Float64Array(size)
      for (let i = 0; i < size; i += 3) points.set(corner(), i)
      let last = 0
      const faces = many(bytes.number(), () => many(bytes.number(), () => (last += bytes.signed())))
      return { ...one, footprint, volume: { points, faces } }
    }),
    trees: trees.map((tree) => ({ ...tree, at: spot() })),
    grounds: many(bytes.number(), () => ({ kind: GROUND_KINDS[bytes.number()]!, area: polygon() })),
  }
}
