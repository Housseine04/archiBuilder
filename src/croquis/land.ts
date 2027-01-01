import type { Point, Project } from '../core/types'
import { landOf } from '../draw/land'
import { groundAt, type Digger } from '../ground'
import { landAt } from '../ground/surface'
import type { Terrain } from '../ground/types'
import type { Polygon } from '../plan/polygon'
import type { Volume } from './eye'
import { prism } from './prism'

/** The ground that a scene stands on, as closed volumes cut off along a ring. */
export interface Floor {
  volumes: Volume[]
  ring: readonly Point[]
}

/** The ground around the building, as far as the project describes it. */
export interface Land {
  /** Null while nothing is said of it: it is drawn flat, at level 0,00. */
  terrain: Terrain | null
  /** Its height while it is the same everywhere, before anything is dug. */
  level: number | null
  /** In French: what is missing of it. */
  notes: string[]
  heightAt(place: Point): number
  /** The part of it inside a convex ring that runs anticlockwise, with what is dug in it, down to a depth. */
  within(ring: readonly Point[], bottom: number): Floor
}

/** The ground is drawn this much lower, or the floors that are level with it would be in the same plane. In metres. */
const SUNK = 0.004

export function landAround(project: Project, dig: Digger): Land {
  const { land, notes } = landOf(project)
  if (!land) {
    return {
      terrain: null, level: 0, notes, heightAt: () => 0,
      within: (ring, bottom) => ({ ring, volumes: ring.length < 3 ? [] : [{ ...prism({ outer: [...ring], holes: [] }, bottom, 0, ''), look: 'ground' }] }),
    }
  }
  const { terrain, level } = land
  return {
    terrain, level, notes,
    heightAt: (place) => groundAt(terrain, place) ?? landAt(terrain.surface, place) ?? 0,
    within(ring, bottom) {
      if (ring.length < 3) return { ring, volumes: [] }
      const outline: Polygon = { outer: [...ring], holes: [] }
      // The building stands in the ground as it is. Only what is open to the sky is taken out of it.
      const cuts = terrain.cuts.filter(({ by, high }) => by === 'dig' || (by === 'air' && high === Infinity)).map((cut) => ({ ...cut, by: 'dig' as const }))
      const { earth, walls } = dig({ ...terrain, outline, cuts })
      return {
        ring, volumes: [
          ...(earth ? [volume(lowered(earth.positions), earth.indices, 'ground')] : []),
          ...walls.map(({ volume: { positions, indices } }) => volume(lowered(positions), indices, 'solid ')),
        ],
      }
    },
  }
}
