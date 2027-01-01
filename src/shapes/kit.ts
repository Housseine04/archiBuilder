import loadManifold, { type Manifold } from 'manifold-3d'
import wasmUrl from 'manifold-3d/manifold.wasm?url'
import type { Polygon } from '../plan'
import type { Piece } from './types'

export type Volume = Pick<Piece, 'positions' | 'indices'>

/** Upright prisms between two heights. */
export interface Block {
  polygons: readonly Polygon[]
  low: number
  high: number
  /** How much wider the polygons are made, on every side. */
  wider?: number
  /** What is outside of all of these is left out. */
  within?: readonly Polygon[]
}

/** Goes through everything around a height. */
export const across = (polygon: Polygon, height: number): Block => ({ polygons: [polygon], low: height - 1, high: height + 1 })

/** A block, less some others. */
export interface Part {
  block: Block
  without: readonly Block[]
}

/** Makes closed volumes. Nothing stays in the memory of the geometry library between two calls. */
export interface Kit {
  /** A block, less the parts that the others take from it. Null when nothing is left. */
  carve(block: Block, taken?: readonly Block[]): Volume | null
  /** The same for several blocks, such as the layers of a wall, less the same parts. */
  carveEach(blocks: readonly Block[], taken: readonly Block[]): Array<Volume | null>
  /** Several parts as one volume, less what the others take from all of them. Null when nothing is left. */
  compose(parts: readonly Part[], taken: readonly Block[]): Volume | null
  /** A closed surface given triangle by triangle, without its triangles that have no area. */
  close(surface: Surface): Volume
  /** Closed surfaces and blocks as one volume, whether they overlap, touch or are apart. */
  unite(surfaces: readonly Surface[], blocks: readonly Block[]): Volume
}

/** A closed surface given triangle by triangle. */
export type Surface = readonly [positions: number[], indices: number[]]

/** How far a corner may stand from a polygon that is made wider, compared with how much wider it is. */
const SHARPEST = 4

const isFilled = ({ polygons, low, high }: Block) => polygons.length > 0 && high - low > 1e-6

export async function createKit(): Promise<Kit> {
  // Node finds the file beside the library. In a page or a worker, Vite says where it is.
  const isNode = typeof process !== 'undefined' && process.versions?.node !== undefined
  const library = await loadManifold(isNode ? undefined : { locateFile: () => wasmUrl })
  library.setup()
  const { CrossSection, Manifold, Mesh } = library

  type Keep = <O extends { delete(): void }>(object: O) => O
  /** Runs a calculation, then frees every object that it kept. */
  const freeing = <T>(work: (keep: Keep) => T): T => {
    const kept: Array<{ delete(): void }> = []
    try {
      return work((object) => {
        kept.push(object)
        return object
      })
    } finally {
      for (const object of kept) object.delete()
    }
  }
  const volumeOf = (solid: Manifold): Volume | null => {
    const { vertProperties, triVerts } = solid.getMesh()
    return triVerts.length === 0 ? null : { positions: vertProperties, indices: triVerts }
  }

  // The holes run the other way round, so they are removed even where they reach past the edge.
  const sectionOf = (polygons: readonly Polygon[], keep: Keep) =>
    keep(new CrossSection(polygons.flatMap(({ outer, holes }) => [outer, ...holes]).map((ring) => ring.map(([x, y]): [number, number] => [x, y]))))
  const blockOf = ({ polygons, low, high, wider, within }: Block, keep: Keep): Manifold => {
    let section = sectionOf(polygons, keep)
    if (wider !== undefined) section = keep(section.offset(wider, 'Miter', SHARPEST))
    if (within) section = keep(section.intersect(sectionOf(within, keep)))
    return keep(keep(section.extrude(high - low)).translate(0, 0, low))
  }
  const surfaceOf = ([positions, indices]: Surface, keep: Keep): Manifold =>
    keep(new Manifold(new Mesh({ numProp: 3, vertProperties: new Float32Array(positions), triVerts: new Uint32Array(indices) })))

  const carveEach: Kit['carveEach'] = (blocks, taken) => freeing((keep) => {
    const cutters = taken.filter(isFilled).map((block) => blockOf(block, keep))
    return blocks.map((block) => {
      if (!isFilled(block)) return null
      const whole = blockOf(block, keep)
      return volumeOf(cutters.length === 0 ? whole : keep(Manifold.difference([whole, ...cutters])))
    })
  })

  return {
    carve: (block, taken = []) => carveEach([block], taken)[0]!,
    carveEach,
    compose: (parts, taken) => freeing((keep) => {
      const solids = parts.filter(({ block }) => isFilled(block)).map(({ block, without }) =>
        keep(Manifold.difference([blockOf(block, keep), ...without.filter(isFilled).map((one) => blockOf(one, keep))])))
      if (solids.length === 0) return null
      return volumeOf(keep(Manifold.difference([keep(Manifold.union(solids)), ...taken.filter(isFilled).map((one) => blockOf(one, keep))])))
    }),
    close: (surface) => freeing((keep) => volumeOf(keep(surfaceOf(surface, keep).removeDegenerates()))!),
    unite: (surfaces, blocks) => freeing((keep) => volumeOf(keep(Manifold.union([
      ...surfaces.map((surface) => surfaceOf(surface, keep)), ...blocks.map((block) => blockOf(block, keep)),
    ])))!),
  }
}

/** Closed volumes with one look as one volume. They must not overlap. */
export function together(volumes: readonly (Volume | null)[]): Volume | null {
  const all = volumes.filter((volume) => volume !== null)
  if (all.length < 2) return all[0] ?? null
  const positions = new Float32Array(all.reduce((total, one) => total + one.positions.length, 0))
  const indices = new Uint32Array(all.reduce((total, one) => total + one.indices.length, 0))
  let [at, from] = [0, 0]
  for (const one of all) {
    positions.set(one.positions, at)
    for (const index of one.indices) indices[from++] = at / 3 + index
    at += one.positions.length
  }
  return { positions, indices }
}
