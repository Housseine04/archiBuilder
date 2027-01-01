import { flatten } from '../../core/path'
import type { Point } from '../../core/types'
import { axis, ghost } from '../ghost'
import type { Scene } from '../scene'
import type { Overlay } from '../types'
import { isClosed, isDig, pathOf } from './parts'
import { clearOf, wallsOf } from './plan'
import type { LandPart } from './types'

const markAt = (at: Point): Overlay => ({ kind: 'handle', at, id: 'mark', shape: 'point' })

/** A part as it will be, over the plan. */
export function ghostsOf({ project }: Scene, part: LandPart, isRefused = false): Overlay[] {
  if (part.kind === 'point') return [markAt(part.at)]
  const points = flatten(pathOf(part), isClosed(part))
  if (isDig(part)) {
    const clear = clearOf(project, part)
    return [
      ...(clear ? [ghost([clear.outer, ...clear.holes], isRefused)] : []),
      ...wallsOf(project, part).map(({ outer, holes }) => ghost([outer, ...holes], isRefused)),
      ...(part.kind === 'ramp' ? [axis(...points)] : []),
    ]
  }
  return part.kind === 'line' ? [axis(...points)] : [ghost([points], isRefused)]
}

/** The line of a part that is there, to show that it is chosen or under the hand. */
export function contourOf({ project }: Scene, part: LandPart, look: 'selected' | 'hovered'): Overlay[] {
  if (part.kind === 'point') return [markAt(part.at)]
  const band = part.kind === 'ramp' ? clearOf(project, part) : null
  return [{ kind: 'line', points: band?.outer ?? flatten(pathOf(part), isClosed(part)), closed: isClosed(part) || band !== null, look }]
}
