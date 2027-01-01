import type { Shape } from '../shapes'
import { GROUND } from '../view/constants'
import type { SavedCamera } from '../view/types'

type Spot3 = readonly [number, number, number]

export interface Box {
  min: Spot3
  max: Spot3
}

/** Choices of display: how one looks at an element that has to be found. Lengths in metres, angles in degrees. */
const FIELD = 30
const LEAST_RADIUS = 2.2
const FROM_OUTSIDE = 18
const FROM_ABOVE = 55
/** Room left around it. */
const AIR = 1.3

/** The box around one element, or around its flat outline while it has no volume. */
export function boxOf({ pieces, outline }: Shape): Box | null {
  const [min, max] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]] as [[number, number, number], [number, number, number]]
  const add = (value: number, axis: 0 | 1 | 2) => {
    min[axis] = Math.min(min[axis], value)
    max[axis] = Math.max(max[axis], value)
  }
  for (const { positions } of pieces) {
    for (let i = 0; i < positions.length; i += 3) for (const axis of [0, 1, 2] as const) add(positions[i + axis]!, axis)
  }
  if (pieces.length === 0 && outline && outline.z !== null) {
    for (const [x, y] of outline.polygon.outer) {
      add(x, 0)
      add(y, 1)
      add(outline.z, 2)
    }
  }
  return min[0] <= max[0] ? { min, max } : null
}

export function joined(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) return null
  const along = (axis: 0 | 1 | 2, end: 'min' | 'max') => boxes.reduce((best, box) => (end === 'min' ? Math.min(best, box.min[axis]) : Math.max(best, box.max[axis])), end === 'min' ? Infinity : -Infinity)
  return { min: [along(0, 'min'), along(1, 'min'), along(2, 'min')], max: [along(0, 'max'), along(1, 'max'), along(2, 'max')] }
}

/**
 * Around what stands out of the ground, or around everything when nothing does. The 3D view measures it in the same way, because a cut is
 * placed from its middle. `foot` is the lowest land at the building, or null for a flat ground. Land opens with the cut: the box then goes
 * down to the lowest floor.
 */
export function extentOf(boxes: readonly Box[], foot: number | null): Box | null {
  const all = joined(boxes)
  const out = joined(boxes.filter(({ max }) => max[2] > (foot ?? GROUND))) ?? all
  return foot === null || !all || !out ? out : { min: [out.min[0], out.min[1], all.min[2]], max: out.max }
}

export const middleOf = ({ min, max }: Box): Spot3 => [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]

/** A camera that shows something from the side of the building where it stands, or from above when it is inside. */
export function frameOf(box: Box, building: Box, isOutside: boolean): SavedCamera {
  const target = middleOf(box)
  const centre = middleOf(building)
  const [dx, dy] = [target[0] - centre[0], target[1] - centre[1]]
  // The bottom of the plan is the front of the building, as for the standard views.
  const angle = isOutside && Math.hypot(dx, dy) > 0.5 ? Math.atan2(dy, dx) : -Math.PI / 2
  const height = ((isOutside ? FROM_OUTSIDE : FROM_ABOVE) * Math.PI) / 180
  const radius = Math.max(LEAST_RADIUS, Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) / 2)
  const away = (radius / Math.sin((FIELD * Math.PI) / 360)) * AIR
  return {
    position: [target[0] + Math.cos(angle) * Math.cos(height) * away, target[1] + Math.sin(angle) * Math.cos(height) * away, Math.max(1, target[2] + Math.sin(height) * away)],
    target, field: FIELD,
  }
}
