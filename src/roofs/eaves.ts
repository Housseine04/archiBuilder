import { pushed, type Footprint } from './footprint'
import { contains } from '../plan/polygon'
import { SAME } from './net'
import { heightOn, sinOf } from './slopes'
import type { Rims } from './solid'
import type { Surface } from './types'

/**
 * The edge of each limit between two layers when the eaves are cut at right angles to the slope: the deeper, the further inwards.
 * Null when a side is so short that it disappears on the way.
 */
export function squarePrints(print: Footprint, depths: readonly number[]): Footprint[] | null {
  const prints = depths.map((depth) => pushed(print, ({ form }) => (form && form.slope !== null ? depth * sinOf(form.slope) : 0)))
  const aligned = prints.map(({ points, loops, lines }) => {
    const ordered = print.loops.map((loop) => {
      const same = loops.find((other) => other.length === loop.length && turnOf(loop, other) >= 0)
      const turn = same ? turnOf(loop, same) : 0
      return same ? [...same.slice(turn), ...same.slice(0, turn)] : []
    })
    return { points, lines, loops: ordered }
  })
  const isComplete = prints.every(({ loops }, i) => loops.length === print.loops.length && aligned[i]!.loops.every((loop) => loop.length > 0))
  return isComplete ? aligned : null
}

/** From which corner on the second loop has the same sides as the first one. -1 when it has others. */
const turnOf = (loop: Footprint['loops'][number], other: Footprint['loops'][number]) =>
  other.findIndex((_, turn) => loop.every(({ side }, i) => other[(i + turn) % other.length]!.side === side))

export const rimsBetween = (top: Footprint, bottom: Footprint): Rims[] => top.loops.map((loop, i) => ({
  top: loop.map(({ point }) => top.points[point]!), bottom: bottom.loops[i]!.map(({ point }) => bottom.points[point]!),
}))

/** Whether no upright step of a surface reaches its edge. */
export const hasEvenCorners = ({ points, loops }: Footprint, surface: Surface): boolean => loops.flat().every(({ point }) => {
  const heights = surface.filter(({ polygon }) => contains(polygon, points[point]!, SAME)).map((plane) => heightOn(plane, points[point]!))
  return Math.max(...heights) - Math.min(...heights) < 1e-5
})
