import type { Opening, Project } from '../../core/types'
import { resolve } from '../../core/values'

export type Jamb = 'start' | 'end'

/** Where a jamb is when the opening is seen from the front of its wall. */
export const sideOfJamb = (jamb: Jamb, isMirrored: boolean): 'left' | 'right' => ((jamb === 'start') !== isMirrored ? 'left' : 'right')

/**
 * The angle that an architect reads, in the opening, from the front face to the jamb: 90 is square, more opens towards the back.
 * The project counts from the direction of the wall, so the jamb seen on the right is turned round. The same way back.
 */
export const turnedAngle = (side: 'left' | 'right') => (angle: number): number => (side === 'left' ? angle : 180 - angle)

/** A jamb in plan, in metres from the end of the opening measured on the path of its wall. Positive to the right, as the front shows it. */
export interface JambLine {
  side: 'left' | 'right'
  /** At the front face and at the back face. */
  front: number
  back: number
  /** As `turnedAngle` gives it. Undefined while it waits for a figure. */
  angle: number | undefined
}

/** `depth` is from the front face to the path. */
export function jambLine(project: Project, { jambs }: Opening, jamb: Jamb, isMirrored: boolean, thickness: number, depth: number): JambLine {
  const side = sideOfJamb(jamb, isMirrored)
  const param = jambs?.[jamb]
  const angle = param ? resolve(project, param) : 90
  const lean = angle === undefined ? 0 : 1 / Math.tan((angle * Math.PI) / 180)
  return { side, front: -depth * lean, back: (thickness - depth) * lean, angle: angle === undefined ? undefined : turnedAngle(side)(angle) }
}
