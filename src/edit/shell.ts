import type { Id, Point, Wall } from '../core/types'
import { heightOf } from '../core/values'
import { area, type Polygon } from '../plan'
import { contains } from '../plan/polygon'
import { cleaned } from './plane'
import type { Scene } from './scene'

/**
 * The outline of a floor or of a roof that follows the external walls around a point. It goes to their outside face, and that
 * of a floor or of a flat roof stops at their inside face when these walls go up past it. The first floor of a storey without walls follows those
 * under it. Null when they do not close around the point.
 */
<<<<<<< ours
export function followed(scene: Scene, at: Point, kind: 'slab' | 'roof' | 'pitched roof', level: Id): Point[] | null {
  const isFirst = kind === 'slab' && scene.placed.every(({ type }) => type !== 'slab')
  const around = ringAround(scene.shell(), at) ?? (isFirst ? ringAround(scene.below()?.shell() ?? [], at) : undefined)
=======
export function followed(scene: Scene, at: Point, kind: 'slab' | 'roof', level: Id): Point[] | null {
  const around = ringAround(scene.shell(), at) ?? ringAround(shellBelow(scene, kind), at)
>>>>>>> theirs
  if (!around) return null
  return (kind !== 'pitched roof' && goPast(scene, kind, level) ? around.inside.toReversed() : around.outside).map(cleaned)
}

const shellBelow = (scene: Scene, kind: 'slab' | 'roof'): readonly Polygon[] =>
  (kind === 'slab' && scene.placed.every(({ type }) => type !== 'slab') ? scene.below()?.shell() ?? [] : [])

/** Whether the walls close somewhere, so that one touch between them is enough. */
export const canFollow = (scene: Scene, kind: 'slab' | 'roof'): boolean =>
  [...scene.shell(), ...shellBelow(scene, kind)].some(({ holes }) => holes.length > 0)

/** The smallest ring of walls around a point. */
function ringAround(shell: readonly Polygon[], at: Point): { inside: Point[]; outside: Point[] } | undefined {
  return shell
    .flatMap(({ outer, holes }) => holes.filter((hole) => contains({ outer: hole, holes: [] }, at)).map((inside) => ({ inside, outside: outer })))
    .sort((a, b) => area({ outer: a.inside, holes: [] }) - area({ outer: b.inside, holes: [] }))[0]
}

/** Whether the external walls reach the top of what lies at a level: those of the storey for its roof, those of the storey below for its floor. */
function goPast(scene: Scene, kind: 'slab' | 'roof', level: Id): boolean {
  const { project } = scene
  const top = heightOf(project, { level })
  const holding = kind === 'roof' ? scene : scene.below()
  if (top === undefined || !holding) return false
  return [...holding.walls.values()].some(({ wall }) => wall.external && reaches(wall, top))

  function reaches({ top: end }: Wall, height: number) {
    const high = heightOf(project, end)
    return high !== undefined && high >= height - 1e-4
  }
}

/** Whether something of a kind already covers a point of the storey. */
export const isCovered = ({ placed }: Scene, at: Point, kind: 'slab' | 'roof'): boolean =>
  placed.some(({ type, body }) => type === kind && body !== null && contains(body, at))
