import type { Opening, Project, Wall } from '../core/types'
import { resolve } from '../core/values'
import type { Polygon } from '../plan'
import type { Lean } from '../plan/body'
import { ribbon } from './ribbon'

/** A sill in plan: what comes out of the face of the wall, and what goes from that face to the frame. */
export interface LedgePlan {
  beyond: Polygon | null
  under: Polygon | null
}

/** `inner` is how far to the left of the path the sill ends in the wall. A size that is not known adds nothing. */
export function ledgeOf(
  project: Project, { ledge }: Opening, { path }: Wall, { from, to, lean }: { from: number; to: number; lean: Lean }, offsets: readonly number[], inner: number,
): LedgePlan | null {
  if (!ledge) return null
  const face = ledge.side === 'left' ? offsets[0]! : offsets.at(-1)!
  const out = (ledge.side === 'left' ? 1 : -1) * (resolve(project, ledge.out) ?? 0)
  const beside = (ledge.beside && resolve(project, ledge.beside)) ?? 0
  const band = (start: number, end: number, a: number, b: number, lean?: Lean) =>
    (Math.abs(a - b) < 1e-6 ? null : ribbon(path, start, end, Math.max(a, b), Math.min(a, b), lean))
  return {
    beyond: band(from + lean[0] * face - beside, to + lean[1] * face + beside, face, face + out),
    under: band(from, to, face, inner, lean),
  }
}
