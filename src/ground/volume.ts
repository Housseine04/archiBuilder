import type { Manifold } from 'manifold-3d'
import type { Id } from '../core/types'
import { groupBy } from '../core/values'
import { boxOf, type Polygon } from '../plan/polygon'
import { loadGeometry } from '../shapes/geometry'
import type { Volume } from '../shapes/types'
import { FAR, SNUG, UNDER } from './constants'
import { flatAt, heightOn } from './plane'
import { lowOf } from './section'
import { highestOf } from './surface'
import type { Plane, Terrain } from './types'

/** What the ground does outside its outline: it has one height, or it carries on the land. */
export type Beyond = number | 'land'

export interface GroundVolumes {
  /** The ground as one closed volume, down to one metre under everything that stands in it. Null when nothing is left. */
  earth: Volume | null
  /** The ground outside the outline, when it is asked for. */
  beyond: Volume | null
  /** The retaining walls of each dig. */
  walls: Array<{ dig: Id; volume: Volume }>
}

/** Makes the volumes of the ground. Nothing stays in the memory of the geometry library between two calls. */
export type Digger = (terrain: Terrain, beyond?: Beyond) => GroundVolumes

export async function createDigger(): Promise<Digger> {
  const { CrossSection, Manifold, Mesh } = await loadGeometry()

  return (terrain, beyond) => {
    const kept: Array<{ delete(): void }> = []
    const keep = <O extends { delete(): void }>(object: O): O => {
      kept.push(object)
      return object
    }
    const sectionOf = ({ outer, holes }: Polygon) => keep(new CrossSection([outer, ...holes].map((ring) => ring.map(([x, y]): [number, number] => [x, y]))))
    const prism = (polygon: Polygon, bottom: Plane, high: number, wider = 0): Manifold => {
      const section = sectionOf(polygon)
      return keep(keep((wider > 0 ? keep(section.offset(wider, 'Miter')) : section).extrude(1)).warp((corner) => {
        corner[2] = corner[2] < 0.5 ? heightOn(bottom, [corner[0], corner[1]]) : high
      }))
    }
    const volumeOf = (solid: Manifold): Volume | null => {
      const { vertProperties, triVerts } = solid.getMesh()
      return triVerts.length === 0 ? null : { positions: vertProperties, indices: triVerts }
    }
    try {
      const low = lowOf(terrain)
      const level = typeof beyond === 'number' ? beyond : low + UNDER
      const deep = Math.min(low, level - UNDER)
      // Over the land, and over what is dug too high to reach it.
      const sky = [...terrain.cuts, ...terrain.walls].reduce((most, { polygon, bottom }) =>
        Math.max(most, ...polygon.outer.map((at) => heightOn(bottom, at))), Math.max(highestOf(terrain.surface), level)) + 1
      const whole = keep(new Manifold(new Mesh(blockUnder(terrain, low))))
      const within = prism(terrain.outline, flatAt(deep - UNDER), sky)
      const land = keep(whole.intersect(within))
      const outside = beyond === undefined ? null : beyond === 'land' ? whole : prism(farAround(terrain.outline), flatAt(deep), level)
      const cuts = terrain.cuts.map(({ polygon, bottom, high, by }) => ({ by, solid: prism(polygon, bottom, Math.min(high, sky), by === 'dig' ? 0 : SNUG) }))
      const [taken, built] = [cuts, cuts.filter(({ by }) => by !== 'dig')].map((list) => list.map(({ solid }) => solid)) as [Manifold[], Manifold[]]
      const less = (solid: Manifold, others: Manifold[]) => volumeOf(others.length > 0 ? keep(Manifold.difference([solid, ...others])) : solid)
      return {
        earth: less(land, taken),
        beyond: outside && less(outside, [within, ...taken]),
        walls: [...groupBy(terrain.walls, ({ dig }) => dig)].flatMap(([dig, parts]) => {
          const volume = less(keep(keep(Manifold.union(parts.map(({ polygon, bottom }) => prism(polygon, bottom, sky)))).intersect(land)), built)
          return volume ? [{ dig, volume }] : []
        }),
      }
    } finally {
      for (const object of kept) object.delete()
    }
  }
}

function farAround({ outer }: Polygon): Polygon {
  const { minX, minY, maxX, maxY } = boxOf(outer)
  return { outer: [[minX - FAR, minY - FAR], [maxX + FAR, minY - FAR], [maxX + FAR, maxY + FAR], [minX - FAR, maxY + FAR]], holes: [] }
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
