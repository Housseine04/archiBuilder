import loadManifold, { type Manifold } from 'manifold-3d'
import wasmUrl from 'manifold-3d/manifold.wasm?url'
import { lazy } from '../core/memo'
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

/** What can be taken from a block: another one, or a closed volume of any form, such as all that is above a ceiling. */
export type Cutter = Block | Volume

/** A block, less some others. */
export interface Part {
  block: Block
  without: readonly Cutter[]
}

/** Makes closed volumes. Nothing stays in the memory of the geometry library between two calls. */
export interface Kit {
  /** Whether everything that it carves leaves the place to something else. */
  isLimited: boolean
  /** A block or a volume, less the parts that the others take from it. Null when nothing is left. */
  carve(block: Cutter, taken?: readonly Cutter[]): Volume | null
  /** The same for several blocks, such as the layers of a wall, less the same parts. */
  carveEach(blocks: readonly Cutter[], taken: readonly Cutter[]): Array<Volume | null>
  /** Several parts as one volume, less what the others take from all of them. Null when nothing is left. */
  compose(parts: readonly Part[], taken: readonly Cutter[]): Volume | null
  /** A closed surface given triangle by triangle, without its triangles that have no area. */
  close(surface: Surface): Volume
  /** Closed surfaces and blocks as one volume, whether they overlap, touch or are apart. */
  unite(surfaces: readonly Surface[], blocks: readonly Block[]): Volume
}

/** A closed surface given triangle by triangle. */
export type Surface = readonly [positions: number[], indices: number[]]

/** How far a corner may stand from a polygon that is made wider, compared with how much wider it is. */
const SHARPEST = 4

const isFilled = (one: Cutter) => ('polygons' in one ? one.polygons.length > 0 && one.high - one.low > 1e-6 : one.indices.length > 0)

/** The geometry library, loaded once for the building and for the ground. */
export const loadGeometry = lazy(async () => {
  // Node finds the file beside the library. In a page or a worker, Vite says where it is.
  const isNode = typeof process !== 'undefined' && process.versions?.node !== undefined
  const library = await loadManifold(isNode ? undefined : { locateFile: () => wasmUrl })
  library.setup()
  return library
})

export async function createKit(): Promise<Kit> {
  const { CrossSection, Manifold, Mesh } = await loadGeometry()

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
  const cutterOf = (one: Cutter, keep: Keep): Manifold =>
    ('polygons' in one ? blockOf(one, keep) : keep(new Manifold(new Mesh({ numProp: 3, vertProperties: one.positions, triVerts: one.indices }))))

  const carveEach: Kit['carveEach'] = (blocks, taken) => freeing((keep) => {
    const cutters = taken.filter(isFilled).map((one) => cutterOf(one, keep))
    return blocks.map((block) => {
      if (!isFilled(block)) return null
      const whole = cutterOf(block, keep)
      return volumeOf(cutters.length === 0 ? whole : keep(Manifold.difference([whole, ...cutters])))
    })
  })

  return {
    isLimited: false,
    carve: (block, taken = []) => carveEach([block], taken)[0]!,
    carveEach,
    compose: (parts, taken) => freeing((keep) => {
      const solids = parts.filter(({ block }) => isFilled(block)).map(({ block, without }) =>
        keep(Manifold.difference([blockOf(block, keep), ...without.filter(isFilled).map((one) => cutterOf(one, keep))])))
      if (solids.length === 0) return null
      return volumeOf(keep(Manifold.difference([keep(Manifold.union(solids)), ...taken.filter(isFilled).map((one) => cutterOf(one, keep))])))
    }),
    close: (surface) => freeing((keep) => volumeOf(keep(surfaceOf(surface, keep).removeDegenerates()))!),
    unite: (surfaces, blocks) => freeing((keep) => volumeOf(keep(Manifold.union([
      ...surfaces.map((surface) => surfaceOf(surface, keep)), ...blocks.map((block) => blockOf(block, keep)),
    ])))!),
  }
}

/** A kit whose volumes all leave their place to others, such as those of a wall that ends under a roof. */
export const limited = (kit: Kit, by: readonly Cutter[]): Kit => (by.length === 0 ? kit : {
  ...kit, isLimited: true,
  carve: (block, taken = []) => kit.carve(block, [...taken, ...by]),
  carveEach: (blocks, taken) => kit.carveEach(blocks, [...taken, ...by]),
  compose: (parts, taken) => kit.compose(parts, [...taken, ...by]),
})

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
