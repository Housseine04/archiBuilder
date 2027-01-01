import type { Id } from '../../core/types'
import type { PlacedNote, Target } from '../../croquis'
import type { Spot } from '../../draw/types'

/** The note under the hand: the nearest one that is not further than `reach`, in millimetres. */
export function noteAt(notes: readonly Pick<PlacedNote, 'id' | 'box'>[], [x, y]: Spot, reach: number): Id | null {
  const far = notes.map(({ id, box }) => ({ id, by: Math.hypot(Math.max(box.minX - x, 0, x - box.maxX), Math.max(box.minY - y, 0, y - box.maxY)) }))
  return nearest(far, reach)?.id ?? null
}

/** A note hangs on the nearest place of the building, when it is not further than this, in millimetres. */
const FAR = 12

export const targetAt = (targets: readonly Target[], [x, y]: Spot): Target | null =>
  nearest(targets.map((target) => ({ target, by: Math.hypot(target.spot[0] - x, target.spot[1] - y) })), FAR)?.target ?? null

const nearest = <T extends { by: number }>(all: readonly T[], reach: number): T | undefined =>
  all.filter(({ by }) => by <= reach).reduce<T | undefined>((best, one) => (best && best.by <= one.by ? best : one), undefined)
