import type { Project, Wall } from '../../core/types'
import { clean, resolve } from '../../core/values'
import type { Box } from './sketch'
import { above, bandsOf, frontOf, thicknessOf, type Band } from './wall-section'

/** What is drawn of a wall when it is not known how far its parts go, and of what goes on below, in metres. */
const SHOWN = { below: 0.28, upper: 0.5, cap: 0.05, over: 0.05 }
/** The tallest upper part that is drawn in full, in metres: a higher one is cut short. */
const TALLEST = 0.9

/** The top of a wall in section, in metres: its front face is at 0 and its top at 0. */
export interface WallTop {
  lower: { bands: Band[]; low: number; high: number }
  upper: { bands: Band[]; low: number; high: number; isOpen: boolean; isShortened: boolean } | null
  cap: Box & { isOpen: boolean } | null
  /** What the cap goes past the front and past the back. Undefined while it waits, null without a cap. */
  over: { front: number | undefined; back: number | undefined } | null
  thickness: number
  /** From the start of the upper part to the top of the wall. */
  upperHeight: number | undefined
  front: 'left' | 'right'
}

export function wallTop(project: Project, wall: Wall): WallTop {
  const front = frontOf(project, wall)
  const bands = bandsOf(project, wall.assembly, front)
  const thickness = thicknessOf(bands)
  const { cap, upper } = wall

  const capThickness = cap && resolve(project, cap.thickness)
  const under = cap ? -(capThickness ?? SHOWN.cap) : 0
  const sideOf = (side: 'left' | 'right') => {
    const param = cap?.[side]
    return param ? resolve(project, param) : 0
  }
  const over = cap ? { front: sideOf(front), back: sideOf(front === 'left' ? 'right' : 'left') } : null

  const upperHeight = upper && above(project, wall.top, upper.from)
  const isTall = upperHeight !== undefined && upperHeight > TALLEST
  const from = upper ? clean(-Math.max(isTall ? TALLEST : upperHeight ?? SHOWN.upper, -under)) : under
  const thinner = upper ? bandsOf(project, upper.assembly, front) : []
  const aside = !upper ? 0 : upper.flush === 'centre' ? (thickness - thicknessOf(thinner)) / 2 : upper.flush === front ? 0 : thickness - thicknessOf(thinner)
  const moved = thinner.map((band): Band => ({ ...band, from: clean(band.from + aside), to: clean(band.to + aside) }))
  const [left, right] = moved.length > 0 ? [moved[0]!.from, moved.at(-1)!.to] : [0, thickness]
  return {
    lower: { bands, low: from - SHOWN.below, high: from },
    upper: upper ? { bands: moved, low: from, high: under, isOpen: upperHeight === undefined, isShortened: isTall } : null,
    cap: cap && over ? { left: left - (over.front ?? SHOWN.over), right: right + (over.back ?? SHOWN.over), low: under, high: 0, isOpen: capThickness === undefined || over.front === undefined || over.back === undefined } : null,
    over, thickness, upperHeight, front,
  }
}
