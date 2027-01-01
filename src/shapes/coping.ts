import { boxesMeet, type Polygon } from '../plan/polygon'
import { SKIN } from './display'
import { across, type Block, type Kit } from './kit'
import type { Plate, StandingWall } from './storeys'
import type { Piece } from './types'

/** What stands on a wall covers it, even this far from it. In metres. */
const NEAR = 1e-3

export interface WallTop {
  wall: StandingWall
  /** What stands on the wall, or rises beside its top. */
  onTop: Polygon[]
}

/** The tops of the walls that have several layers. A single layer needs no coping. */
export function wallTops(walls: readonly StandingWall[], plates: readonly Plate[]): Map<string, WallTop> {
  const others = [...walls, ...plates]
  return new Map(walls.filter(({ shape }) => shape.layers.length > 1).map((wall) => [wall.wall.id, {
    wall,
    onTop: others.filter((other) => other.low < wall.high + NEAR && other.high > wall.high + NEAR && boxesMeet(other.box, wall.box, -NEAR)).map(({ polygon }) => polygon),
  }]))
}

/**
 * Closes the top of a wall where it ends in the open air, in front of its layers. The project says nothing of a coping,
 * so it has no finish and is no part of the building.
 */
export function makeCoping({ wall: { polygon, shape, low, high }, onTop }: WallTop, kit: Kit): Piece | null {
  const volume = kit.carve({ polygons: [polygon], low: high, high: high + SKIN }, [
    ...onTop.map((one): Block => ({ ...across(one, high), wider: NEAR })),
    ...shape.openings.filter(({ head }) => low + head > high - NEAR).map((opening) => across(opening.polygon, high)),
  ])
  return volume && { role: 'lining', finish: null, ...volume }
}
