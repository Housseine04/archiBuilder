import type { Opening, Param, Project } from '../core/types'
import { resolve } from '../core/values'
import type { Lean } from '../plan/body'
import { DOOR, FRAME } from './display'

/** Two distances along a path, or two heights. */
export type Span = readonly [start: number, end: number]

/** An opening along the path of its wall. */
interface Placed {
  from: number
  to: number
  lean: Lean
}

/** How wide the uprights and the bars of an opening are, seen from the front. */
export const frameOf = ({ kind }: Pick<Opening, 'kind'>): number => (kind === 'door' ? DOOR.frame : FRAME.width)

/** What is free between the two jambs of an opening, between two offsets to the left of the path. */
export const clearOf = ({ from, to, lean: [start, end] }: Placed, left: number, right = left): Span =>
  [from + Math.max(start * left, start * right), to + Math.min(end * left, end * right)]

/** The middle of the uprights of an opening along the path, for a frame that is free between two distances. One that is not known is left out. */
export function uprightsOf(project: Project, opening: Opening, { from }: Placed, [start, end]: Span): number[] {
  const { panels = 1, mullions } = opening
  if (mullions) return placesIn(project, mullions, from, [start, end])
  const width = opening.kind === 'door' ? 0 : frameOf(opening)
  const count = opening.kind === 'door' ? 1 : panels
  return Array.from({ length: count - 1 }, (_, i) => start + width / 2 + ((i + 1) * (end - start - width)) / count)
}

/** The middle of the bars across an opening, between its bottom and its top. */
export const barsOf = (project: Project, { transoms = [] }: Opening, [low, high]: Span): number[] => placesIn(project, transoms, low, [low, high])

const placesIn = (project: Project, places: readonly Param[], from: number, [start, end]: Span): number[] =>
  places.flatMap((one) => resolve(project, one) ?? []).map((at) => from + at).filter((at) => at > start && at < end).sort((a, b) => a - b)

/** What is left between two edges when a frame goes around and there are parts of it in the middle. */
export function spansBetween([start, end]: Span, middles: readonly number[], width: number): Span[] {
  const all = [start + width / 2, ...middles, end - width / 2]
  return all.slice(1).map((next, i): Span => [all[i]! + width / 2, next - width / 2]).filter(([a, b]) => b > a)
}

/** Which panel the leaves of a door fill: the one at its hinge, or the widest. The others are fixed. */
export function leafPanel({ leaf }: Opening, panels: readonly Span[]): number {
  if (leaf && !leaf.double) return leaf.hinge === 'start' ? 0 : panels.length - 1
  const widths = panels.map(([start, end]) => end - start)
  return widths.indexOf(Math.max(...widths))
}
