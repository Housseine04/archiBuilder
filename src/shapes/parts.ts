import type { Id, Project, Wall } from '../core/types'
import { heightOf } from '../core/values'
import type { Polygon, WallShape } from '../plan'

type Drawn = Extract<WallShape, { ok: true }>

/** What stands of a wall between two heights. */
export interface WallPart extends Pick<Drawn, 'outline' | 'layers' | 'offsets' | 'openings'> {
  assembly: Id
  low: number
  high: number
}

export interface WallParts {
  /** The openings are counted from here. */
  base: number
  /** From the bottom up, as far as they are known: a thinner top is a part of its own. */
  parts: WallPart[]
  cap?: { outline: Polygon; low: number; high: number }
}

/** Less than this is no height. In metres. */
const FLAT = 1e-6

/** Null while the height of the wall is not known. */
export function partsOfWall(project: Project, wall: Wall, shape: Drawn): WallParts | null {
  const [base, top] = [heightOf(project, wall.base), heightOf(project, wall.top)]
  if (base === undefined || top === undefined) return null
  const { cap, upper } = shape
  const high = cap?.from === undefined ? top : Math.max(base, base + cap.from)
  const from = wall.upper && heightOf(project, wall.upper.from)
  const split = from === undefined ? high : Math.min(high, Math.max(base, from))
  const parts = [
    { ...shape, assembly: wall.assembly, low: base, high: split },
    ...(wall.upper && upper ? [{ ...upper, assembly: wall.upper.assembly, low: split, high }] : []),
  ].filter((part) => part.high - part.low > FLAT)
  // Without what is under it, a cap would float.
  const isCapped = cap && top - high > FLAT && parts.at(-1)?.high === high
  return { base, parts, ...(isCapped && { cap: { outline: cap.outline, low: high, high: top } }) }
}
