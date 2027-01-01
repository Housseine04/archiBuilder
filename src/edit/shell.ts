import type { Id, Point, Wall } from '../core/types'
import { find, heightOf } from '../core/values'
import { area, type Polygon } from '../plan'
import { contains } from '../plan/polygon'
import { cleaned } from './plane'
import { sceneOf, type Scene } from './scene'

/**
 * The outline of a floor or of a flat roof that follows the external walls around a point. It goes to their outside face,
 * and stops at their inside face when these walls go up past it. Null when they do not close around the point.
 */
export function followed(scene: Scene, at: Point, kind: 'slab' | 'roof', level: Id): Point[] | null {
  const around = ringAround(scene.shell(), at)
  if (!around) return null
  return (goPast(scene, kind, level) ? around.inside.toReversed() : around.outside).map(cleaned)
}

/** The smallest ring of walls around a point. */
function ringAround(shell: readonly Polygon[], at: Point): { inside: Point[]; outside: Point[] } | undefined {
  return shell
    .flatMap(({ outer, holes }) => holes.filter((hole) => contains({ outer: hole, holes: [] }, at)).map((inside) => ({ inside, outside: outer })))
    .sort((a, b) => area({ outer: a.inside, holes: [] }) - area({ outer: b.inside, holes: [] }))[0]
}

/** Whether the external walls reach the top of what lies at a level: those of the storey for its roof, those of the storey below for its floor. */
function goPast({ project, storey, walls }: Scene, kind: 'slab' | 'roof', level: Id): boolean {
  const top = heightOf(project, { level })
  const holding = kind === 'roof' ? storey : storeyBelow({ project, storey })
  if (top === undefined || holding === undefined) return false
  const below = holding === storey ? walls : sceneOf(project, holding).walls
  return [...below.values()].some(({ wall }) => wall.external && reaches(wall, top))

  function reaches({ top: end }: Wall, height: number) {
    const high = heightOf(project, end)
    return high !== undefined && high >= height - 1e-4
  }
}

function storeyBelow({ project, storey }: Pick<Scene, 'project' | 'storey'>): Id | undefined {
  const order = find(project.storeys, storey)!.order
  return Object.values(project.storeys).filter((one) => one.order < order).sort((a, b) => b.order - a.order)[0]?.id
}

/** Whether something of a kind already covers a point of the storey. */
export const isCovered = ({ placed }: Scene, at: Point, kind: 'slab' | 'roof'): boolean =>
  placed.some(({ type, body }) => type === kind && body !== null && contains(body, at))
