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
}

/** Makes closed volumes. Nothing stays in the memory of the geometry library between two calls. */
export interface Kit {
  /** A block, less the parts that the others take from it. Null when nothing is left. */
  carve(block: Block, taken?: readonly Block[]): Volume | null
  /** The same for several blocks, such as the layers of a wall, less the same parts. */
  carveEach(blocks: readonly Block[], taken: readonly Block[]): Array<Volume | null>
  /** A closed surface given triangle by triangle, without its triangles that have no area. */
  close(positions: number[], indices: number[]): Volume
}

const isFilled = ({ polygons, low, high }: Block) => polygons.length > 0 && high - low > 1e-6

export async function createKit(): Promise<Kit> {
  // Node finds the file beside the library. In a page or a worker, Vite says where it is.
  const isNode = typeof process !== 'undefined' && process.versions?.node !== undefined
  const library = await loadManifold(isNode ? undefined : { locateFile: () => wasmUrl })
  library.setup()
  const { CrossSection, Manifold, Mesh } = library

  /** Runs a calculation, then frees every object that it kept. */
  const freeing = <T>(work: (keep: <O extends { delete(): void }>(object: O) => O) => T): T => {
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

  const carveEach: Kit['carveEach'] = (blocks, taken) => freeing((keep) => {
    const solidOf = ({ polygons, low, high }: Block): Manifold => {
      // The holes run the other way round, so they are removed even where they reach past the edge.
      const rings = polygons.flatMap(({ outer, holes }) => [outer, ...holes])
      const section = keep(new CrossSection(rings.map((ring) => ring.map(([x, y]): [number, number] => [x, y]))))
      return keep(keep(section.extrude(high - low)).translate(0, 0, low))
    }
    const cutters = taken.filter(isFilled).map(solidOf)
    return blocks.map((block) => {
      if (!isFilled(block)) return null
      const whole = solidOf(block)
      return volumeOf(cutters.length === 0 ? whole : keep(Manifold.difference([whole, ...cutters])))
    })
  })

  return {
    carve: (block, taken = []) => carveEach([block], taken)[0]!,
    carveEach,
    close: (positions, indices) => freeing((keep) => {
      const mesh = new Mesh({ numProp: 3, vertProperties: new Float32Array(positions), triVerts: new Uint32Array(indices) })
      return volumeOf(keep(keep(new Manifold(mesh)).removeDegenerates()))!
    }),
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
