import type { Dig, DigSide, Height, Point, Project } from '../../core/types'
import { resolve } from '../../core/values'
import { readDig } from '../../ground/digs'
import type { Polygon } from '../../plan/polygon'
import { polygonOf } from '../../plan/rings'
import { ribbon } from '../../shapes/ribbon'
import { given } from '../change'
import { nearestOn } from '../plane'
import type { Scene } from '../scene'

/** Stands for the levels that a dig follows: its place on the plan does not depend on them. */
const ANY = ':any'

/** What is clear at the bottom of a dig. Null for a ramp whose width is unknown. */
export function clearOf(project: Project, dig: Dig): Polygon | null {
  if (dig.kind === 'well') return polygonOf(dig.outline)
  const width = resolve(project, dig.width)
  return width !== undefined && width > 0 ? ribbon(dig.path, 0, Infinity, width / 2, -width / 2) : null
}

/** The retaining walls of a dig on the plan, whatever is known of its heights. Those without a thickness are left out. */
export function wallsOf(project: Project, dig: Dig): Polygon[] {
  const level: Height = { level: ANY }
  const shown = (side: DigSide): DigSide => {
    const value = side.hold === 'wall' ? resolve(project, side.thickness) : undefined
    return value !== undefined && value > 0 ? side : { hold: 'nothing' }
  }
  const laid: Dig = dig.kind === 'well' ? { ...dig, bottom: level, sides: dig.sides.map(shown) } : { ...dig, from: level, to: level, left: shown(dig.left), right: shown(dig.right) }
  const levels = { ...project.levels, [ANY]: { id: ANY, name: '', elevation: given(0) } }
  return readDig({ ...project, levels }, laid, 0).walls.map(({ polygon }) => polygon)
}

/** Places along a side where it has to touch the building. */
const PLACES = [0.1, 0.5, 0.9]

/** Which sides of an outline run along the outside of the building, which then holds the earth there. */
export function sidesAlongBuilding(scene: Scene, points: readonly Point[], reach: number): boolean[] {
  const rings = scene.shell().map(({ outer }) => outer)
  const isOnFace = (at: Point) => rings.some((ring) => ring.some((from, i) => nearestOn(at, from, ring[(i + 1) % ring.length]!).gap <= reach))
  return points.map((from, i) => {
    const to = points[(i + 1) % points.length]!
    return PLACES.every((part) => isOnFace([from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part]))
  })
}
