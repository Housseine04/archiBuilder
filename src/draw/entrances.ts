import type { Id, Point, Project } from '../core/types'
import { find, heightOf } from '../core/values'
import { groundAt } from '../ground/at'
import type { Terrain } from '../ground/types'
import { pointAt } from '../plan'
import { outdoorSides, placedWalls } from '../shapes/storeys'
import { across, type View } from './faces'

/** A door to the outside, with the ground in front of it. */
export interface Entrance {
  /** Where the ground begins in front of it, across the drawing. In metres. */
  at: number
  /** Which way the outside is on the drawing, when the door is cut: -1 for the left, 1 for the right. 0 when one looks at the door. */
  out: -1 | 0 | 1
  /** Whether the drawing looks at the outside of the door, and not along its wall. */
  isFaced: boolean
  /** Top of its sill, and the ground. In metres above level 0,00. */
  threshold: number
  ground: number
}

/** How far from a door the ground is looked for, past its steps, and how closely. In metres. */
const AWAY = { to: 3, step: 0.1 }
/** Smaller differences are written 0,00. In metres. */
const SAME = 0.005
/** A floor this much under the ground is still the one that people walk into. In metres. */
const SUNK = 1
/** Floors this close are one floor. In metres. */
const LEVEL = 0.02
/** A façade looks at a door that turns less than this away from it. A door on a corner cut at 45° is seen from both sides. */
const FACED = Math.cos((46 * Math.PI) / 180)

/** The doors through which one comes in from the ground. A door of an upper floor, above another floor, is not one. */
export function entrancesOf(project: Project, terrain: Terrain, openings: Iterable<Id>, view: View): Entrance[] {
  const floors = Object.values(project.storeys).flatMap(({ level }) => heightOf(project, { level }) ?? [])
  return [...openings].sort().flatMap((id): Entrance[] => {
    const door = find(project.elements, id)
    const wall = door?.type === 'opening' && door.kind === 'door' ? find(project.elements, door.wall) : undefined
    if (wall?.type !== 'wall' || !wall.external) return []
    const placed = placedWalls(project, wall.storey).get(wall.id)
    const own = placed?.shape.ok ? placed.shape.openings.find((opening) => opening.id === id) : undefined
    const [base, sides] = [heightOf(project, wall.base), outdoorSides(project, wall.storey).get(wall.id)]
    if (!placed || !own || base === undefined || !sides) return []

    const { at: [x, y], direction: [dx, dy] } = pointAt(wall.path, (own.from + own.to) / 2)
    const faces = [...(sides.left ? [[1, placed.offsets[0]!]] : []), ...(sides.right ? [[-1, placed.offsets.at(-1)!]] : [])] as [number, number][]
    const ground = faces.flatMap(([way, offset]) => {
      for (let away = AWAY.step; away <= AWAY.to; away += AWAY.step) {
        const aside = offset + way * away
        const place: Point = [x - dy * aside, y + dx * aside]
        const height = groundAt(terrain, place)
        const out = Math.round(way * across(view)([-dy, dx])) as Entrance['out']
        const isFaced = way * (dy * view.ahead[0] - dx * view.ahead[1]) > FACED
        if (height !== null) return [{ at: across(view)(place), out, isFaced, height }]
      }
      return []
    })[0]
    const threshold = base + own.sill
    if (!ground || Math.abs(threshold - ground.height) < SAME) return []
    if (floors.some((floor) => floor > ground.height - SUNK && floor < threshold - LEVEL)) return []
    return [{ at: ground.at, out: ground.out, isFaced: ground.isFaced, threshold, ground: ground.height }]
  })
}
