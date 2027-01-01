import type { Id } from '../core/types'
import { groupBy } from '../core/values'
import { boxesMeet, boxOf, type Polygon } from '../plan/polygon'
import { SKIN } from './display'
import { across, type Block, type Kit } from './kit'
import type { Upright } from './roofs'
import type { Plate, Standing, StandingWall } from './storeys'
import type { Piece } from './types'

/** What stands on a wall covers it, even this far from it. In metres. */
const NEAR = 1e-3

export interface WallTop {
  wall: StandingWall
  /** What stands on the wall, or rises beside its top. */
  onTop: Polygon[]
}

/** The tops of the walls that have several layers. A single layer needs no coping, and a wall that has a cap shows nothing of them. */
export function wallTops(walls: readonly StandingWall[], plates: readonly Plate[]): Map<string, WallTop[]> {
  return groupBy(walls.filter(({ layers, isCapped }) => layers.length > 1 && !isCapped).map((wall): WallTop => ({
    wall,
    onTop: [
      ...walls.filter((other) => other.high > wall.high + NEAR && isAt(other, wall)),
      ...plates.filter((plate) => plate.high > wall.high - NEAR && isAt(plate, wall)),
    ].map(({ polygon }) => polygon),
  })), ({ wall }) => wall.wall.id)
}

/** Whether it is over a wall or goes through the height of its top. */
const isAt = (other: Standing, wall: StandingWall) => other.low < wall.high + NEAR && boxesMeet(other.box, wall.box, -NEAR)

/** By wall and pillar, the floors over it that have their top at the same height: one walks on them, and it must not show in them. */
export const floorsOver = (uprights: readonly Upright[], plates: readonly Plate[]): Map<Id, Block[]> => new Map(uprights.flatMap(({ id, polygon, high }) => {
  const box = boxOf(polygon.outer)
  const over = plates.filter((plate) => Math.abs(plate.high - high) < NEAR && boxesMeet(plate.box, box, -NEAR))
  return over.length > 0 ? [[id, over.map((plate): Block => ({ polygons: [plate.polygon], low: high - SKIN, high: high + SKIN }))]] : []
}))

/**
 * Closes the top of a wall where it ends in the open air, in front of its layers. The project says nothing of a coping,
 * so it has no finish and is no part of the building.
 */
export function makeCoping({ wall: { polygon, openings, base, low, high }, onTop }: WallTop, kit: Kit): Piece | null {
  const volume = kit.carve({ polygons: [polygon], low: high, high: high + SKIN }, [
    ...onTop.map((one): Block => ({ ...across(one, high), wider: NEAR })),
    ...openings.filter(({ sill, head }) => base + sill < high && base + head > Math.max(low, high - NEAR)).map((opening) => across(opening.polygon, high)),
  ])
  return volume && { role: 'lining', finish: null, ...volume }
}
