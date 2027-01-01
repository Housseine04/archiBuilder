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
  /** The part of it inside a convex ring that runs anticlockwise, with what is dug in it. */
  within(ring: readonly Point[]): Floor
}

/** The ground is drawn this much lower, or the floors that are level with it would be in the same plane. In metres. */
const SUNK = 0.004

/** `low` is under everything that stands in the ground. */
export function landAround(project: Project, dig: Digger, low: number): Land {
  const { land, notes } = landOf(project)
  if (!land) {
    return {
      terrain: null, level: 0, notes: ['Hauteur du sol non donnée : il est tracé au niveau 0,00.', ...notes], heightAt: () => 0,
      within: (ring) => ({ ring, volumes: ring.length < 3 ? [] : [{ ...prism({ outer: [...ring], holes: [] }, low, -SUNK, ''), look: 'ground' }] }),
    }
  }
  const { terrain, level } = land
  return {
    terrain, level, notes,
    heightAt: (place) => groundAt(terrain, place) ?? landAt(terrain.surface, place) ?? 0,
    within(ring) {
      if (ring.length < 3) return { ring, volumes: [] }
      const outline: Polygon = { outer: [...ring], holes: [] }
      // The building stands in the ground as it is. Only what is open to the sky is taken out of it.
      const cuts = terrain.cuts.filter(({ by, high }) => by === 'dig' || (by === 'air' && high === Infinity)).map((cut) => ({ ...cut, by: 'dig' as const }))
      const { earth, walls } = dig({ ...terrain, outline, cuts })
      const placed = (look: string, { positions, indices }: Pick<Volume, 'positions' | 'indices'>): Volume =>
        ({ id: '', type: 'slab', role: 'body', finish: null, look, indices, positions: positions.map((value, i) => (i % 3 === 2 ? value - SUNK : value)) })
      return { ring, volumes: [...(earth ? [placed('ground', earth)] : []), ...walls.map(({ volume }) => placed('solid ', volume))] }
    },
  }
}
