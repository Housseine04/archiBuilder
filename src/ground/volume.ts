import loadManifold, { type Manifold } from 'manifold-3d'
import wasmUrl from 'manifold-3d/manifold.wasm?url'
import type { Id } from '../core/types'
import type { Polygon } from '../plan/polygon'
import { groupBy } from '../core/values'
import type { Volume } from '../shapes/kit'
import { lowOf } from './section'
import { heightOn } from './plane'
import { highestOf } from './surface'
import type { Plane, Terrain } from './types'

export interface GroundVolumes {
  /** The ground as one closed volume, down to one metre under everything that stands in it. Null when nothing is left. */
  earth: Volume | null
  /** The retaining walls of each dig. */
  walls: Array<{ dig: Id; volume: Volume }>
}

/** Makes the volumes of the ground. Nothing stays in the memory of the geometry library between two calls. */
export type Digger = (terrain: Terrain) => GroundVolumes

export async function createDigger(): Promise<Digger> {
  // Node finds the file beside the library. In a page or a worker, Vite says where it is.
  const isNode = typeof process !== 'undefined' && process.versions?.node !== undefined
  const library = await loadManifold(isNode ? undefined : { locateFile: () => wasmUrl })
  library.setup()
  const { CrossSection, Manifold, Mesh } = library

  return (terrain) => {
    const kept: Array<{ delete(): void }> = []
    const keep = <O extends { delete(): void }>(object: O): O => {
      kept.push(object)
      return object
    }
    const sectionOf = ({ outer, holes }: Polygon) => keep(new CrossSection([outer, ...holes].map((ring) => ring.map(([x, y]): [number, number] => [x, y]))))
    const prism = (polygon: Polygon, bottom: Plane, high: number): Manifold => keep(keep(sectionOf(polygon).extrude(1)).warp((corner) => {
      corner[2] = corner[2] < 0.5 ? heightOn(bottom, [corner[0], corner[1]]) : high
    }))
    const volumeOf = (solid: Manifold): Volume | null => {
      const { vertProperties, triVerts } = solid.getMesh()
      return triVerts.length === 0 ? null : { positions: vertProperties, indices: triVerts }
    }
    try {
      const [low, sky] = [lowOf(terrain), highestOf(terrain.surface) + 1]
      const land = keep(keep(new Manifold(new Mesh(blockUnder(terrain, low)))).intersect(prism(terrain.outline, [0, 0, low - 1], sky)))
      const cuts = terrain.cuts.map(({ polygon, bottom, high, by }) => ({ by, solid: prism(polygon, bottom, Math.min(high, sky)) }))
      const built = cuts.filter(({ by }) => by !== 'dig').map(({ solid }) => solid)
      return {
        earth: volumeOf(cuts.length > 0 ? keep(Manifold.difference([land, ...cuts.map(({ solid }) => solid)])) : land),
        walls: [...groupBy(terrain.walls, ({ dig }) => dig)].flatMap(([dig, parts]) => {
          const whole = keep(keep(Manifold.union(parts.map(({ polygon, bottom }) => prism(polygon, bottom, sky)))).intersect(land))
          const volume = volumeOf(built.length > 0 ? keep(Manifold.difference([whole, ...built])) : whole)
          return volume ? [{ dig, volume }] : []
        }),
      }
    } finally {
      for (const object of kept) object.delete()
    }
  }
}

/** The land as a closed block with a flat underside. */
function blockUnder({ surface: { points, triangles } }: Terrain, low: number) {
  const count = points.length
  const edges = new Map(triangles.flatMap(([a, b, c]) => [[a, b], [b, c], [c, a]] as const).map(([a, b]) => [a * count + b, [a, b] as const]))
  const sides = [...edges.values()].filter(([a, b]) => !edges.has(b * count + a))
  return {
    numProp: 3,
    vertProperties: new Float32Array([...points.flat(), ...points.flatMap(([x, y]) => [x, y, low])]),
    triVerts: new Uint32Array([
      ...triangles.flat(),
      ...triangles.flatMap(([a, b, c]) => [a + count, c + count, b + count]),
      ...sides.flatMap(([a, b]) => [a, a + count, b + count, a, b + count, b]),
    ]),
  }
}
