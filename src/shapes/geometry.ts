import loadManifold, { type Manifold } from 'manifold-3d'
import wasmUrl from 'manifold-3d/manifold.wasm?url'
import { lazy } from '../core/memo'
import type { Polygon } from '../plan'
import type { Block, Cutter, Kit, Surface } from './kit'
import type { Volume } from './types'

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
