import type { Id, Path, Point, Project, Wall } from '../core/types'
import { gap, nearestOn } from '../edit/plane'
import { pathLength, pointAt, storeyPlan } from '../plan'
import { contains, type Polygon } from '../plan/polygon'
import { straightOf } from './curves'

/** In metres: two walls further apart than this are two walls. */
export const OTHER = 0.5
/** The sine of the angle from which two walls are not the same one: 20 degrees. */
const SIDEWAYS = 0.34

/** Finds the walls of a storey that run under most of a wall drawn on a sheet. */
export function wallsUnder(project: Project, storey: Id, walls: readonly Wall[], near: number): (path: Path) => Wall[] {
  if (walls.length === 0) return () => []
  const shapes = storeyPlan(project, storey).walls
  return (path) => {
    const samples = placesOf(path).map(({ at }) => at)
    return walls.filter((wall) => samples.filter((at) => isOn(wall, shapes.get(wall.id), at, near)).length * 2 > samples.length)
  }
}

/** Places all along a wall, with its direction there. */
export function placesOf(path: Path): ReturnType<typeof pointAt>[] {
  const length = pathLength(path)
  return [0.15, 0.35, 0.5, 0.65, 0.85].map((share) => pointAt(path, share * length))
}

/** With a direction, only to what runs along it: a wall that ends there is another wall. */
export function distanceTo(path: Path, at: Point, direction?: Point): number {
  const points = straightOf(path)
  return Math.min(...points.slice(1).flatMap((b, i) => {
    const a = points[i]!
    const across = direction ? Math.abs((b[0] - a[0]) * direction[1] - (b[1] - a[1]) * direction[0]) / gap(a, b) : 0
    return across > SIDEWAYS ? [] : [nearestOn(at, a, b).gap]
  }))
}

/** On the wall itself, whichever of its faces is drawn. */
function isOn({ path }: Wall, shape: { ok: true; outline: Polygon } | { ok: false } | undefined, at: Point, near: number): boolean {
  return shape?.ok ? contains(shape.outline, at, near) : distanceTo(path, at) <= OTHER / 2
}
