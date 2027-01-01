import { find } from '../core/values'
import { pointAt } from '../plan'
import { FRAME } from '../shapes/display'
import { seatIn } from '../shapes/openings'
import { barsOf, clearOf, uprightsOf } from '../shapes/panes'
import { placedWalls } from '../shapes/storeys'
import type { Place } from './eye'
import type { Subject } from './subject'

/** How far in front of the glass the lines are, just past the frame that holds it. In metres. */
const BEFORE = FRAME.depth / 2 + 0.01

/** The uprights and the bars that divide the openings of the outside, each as one line. */
export function panesOf({ project, bays }: Subject): { from: Place; to: Place }[] {
  return bays.flatMap(({ opening, out, low, high }) => {
    const wall = find(project.elements, opening.wall)
    const placed = wall?.type === 'wall' ? placedWalls(project, wall.storey).get(wall.id) : undefined
    const own = placed?.shape.ok ? placed.shape.openings.find(({ id }) => id === opening.id) : undefined
    if (wall?.type !== 'wall' || !placed || !own) return []
    const { left, right } = seatIn(opening, wall, placed.offsets, find(project.assemblies, wall.assembly)?.layers ?? [])
    const on = (at: number, z: number): Place => {
      const { at: [x, y], direction: [dx, dy] } = pointAt(wall.path, at)
      const aside = (left + right) / 2 + (out[1] * dx - out[0] * dy > 0 ? BEFORE : -BEFORE)
      return [x - dy * aside, y + dx * aside, z]
    }
    const free = clearOf(own, left, right)
    const uprights = uprightsOf(project, opening, own, free)
    const stops = [free[0], ...uprights, free[1]]
    return [
      ...uprights.map((at) => ({ from: on(at, low), to: on(at, high) })),
      ...barsOf(project, opening, [low, high]).flatMap((z) => stops.slice(1).map((at, i) => ({ from: on(stops[i]!, z), to: on(at, z) }))),
    ]
  })
}
