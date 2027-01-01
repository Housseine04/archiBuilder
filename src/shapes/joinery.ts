import type { Id, Opening, Path, Project } from '../core/types'
import type { Lean } from '../plan/body'
import { DOOR, FRAME, HANDLE } from './display'
import { together, type Block, type Kit } from './kit'
import { barsOf, clearOf, leafPanel, spansBetween, uprightsOf, type Span } from './panes'
import type { Looks } from './reading'
import { ribbon } from './ribbon'
import type { Piece, PieceRole, Volume } from './types'

/** An opening in a wall: between two distances along its path, and between two heights. */
export interface Hole {
  path: Path
  from: number
  to: number
  lean: Lean
  low: number
  high: number
}

/** Two distances to the left of the path. */
export interface Seat {
  left: number
  right: number
}

/** What is free between the parts of a frame, side by side at the same heights. */
interface Row {
  spans: readonly Span[]
  low: number
  high: number
}

const piece = (role: PieceRole, finish: Id | null, volume: Volume | null): Piece | null => volume && { role, finish, ...volume }

const centred = (at: number, depth: number): Seat => ({ left: at + depth / 2, right: at - depth / 2 })

const middleOf = ({ left, right }: Seat): number => (left + right) / 2

/** `lean` is for the two ends of all the spans. */
const band = ({ path }: Hole, spans: readonly Span[], { left, right }: Seat, low: number, high: number, lean: Lean = [0, 0]): Block => ({
  polygons: spans.flatMap(([start, end], i) => ribbon(path, start, end, left, right, [i === 0 ? lean[0] : 0, i === spans.length - 1 ? lean[1] : 0]) ?? []), low, high,
})

const glassIn = (hole: Hole, rows: readonly Row[], at: number, thick: number, kit: Kit): Volume | null =>
  together(rows.map(({ spans, low, high }) => kit.carve(band(hole, spans, centred(at, thick), low, high))))

/** A frame around panels of glass, with its uprights and its bars. It fills the seat with a thin edge when the seat is deeper than the frame. */
export function windowPieces(project: Project, opening: Opening, hole: Hole, seat: Seat, { opaque, glass }: Looks, kit: Kit): Array<Piece | null> {
  const { low, high } = hole
  const frame = centred(middleOf(seat), FRAME.depth)
  const free = clearOf(hole, frame.left, frame.right)
  const spans = spansBetween(free, uprightsOf(project, opening, hole, free), FRAME.width)
  const rows = spansBetween([low, high], barsOf(project, opening, [low, high]), FRAME.width).map(([low, high]): Row => ({ spans, low, high }))
  const panes = (own: readonly Row[]) => piece('glass', glass, glassIn(hole, own, middleOf(seat), FRAME.glass, kit))
  const isBay = opening.kind === 'glazed'
  const way = isBay ? panes(rows.slice(0, 1)) : null
  return [
    piece('frame', opaque, frameIn(hole, seat, rows, low + FRAME.lining, kit)),
    way && { ...way, isWayThrough: true },
    panes(isBay ? rows.slice(1) : rows),
  ]
}

/** `bottom` is that of the thin edge. */
function frameIn(hole: Hole, seat: Seat, rows: readonly Row[], bottom: number, kit: Kit): Volume | null {
  const { from, to, low, high, lean } = hole
  const frame = centred(middleOf(seat), FRAME.depth)
  const edge = { left: Math.max(seat.left, frame.left), right: Math.min(seat.right, frame.right) }
  // Further than the edge on both sides, so that what is cut goes through.
  const through = { left: edge.left + FRAME.width, right: edge.right - FRAME.width }
  const { lining } = FRAME
  const inside = (depth: Seat) => band(hole, [[from + lining, to - lining]], depth, bottom, high - lining, lean)
  return kit.carve(band(hole, [[from, to]], edge, low, high, lean), [
    ...rows.map((row) => band(hole, row.spans, through, row.low, row.high)),
    ...(edge.left > frame.left ? [inside({ left: through.left, right: frame.left })] : []),
    ...(edge.right < frame.right ? [inside({ left: frame.right, right: through.right })] : []),
  ])
}

/** A frame without a bottom, and closed leaves near the face towards which they open. What is beside or above the leaves is fixed glass. */
export function doorPieces(project: Project, opening: Opening, hole: Hole, seat: Seat, isExternal: boolean, { opaque, glass }: Looks, kit: Kit): Array<Piece | null> {
  const { leaf } = opening
  const { from, to, lean, low, high } = hole
  const under = low - DOOR.frame
  // Inside, the frame covers the whole thickness of the wall and stands a little out of it.
  const whole = isExternal ? centred(middleOf(seat), FRAME.depth) : { left: seat.left + DOOR.proud, right: seat.right - DOOR.proud }
  const free = isExternal ? clearOf(hole, whole.left, whole.right) : clearOf(hole, 0)
  const panels = spansBetween(free, uprightsOf(project, opening, hole, free), DOOR.frame)
  const [lowest, ...above] = spansBetween([low, high], barsOf(project, opening, [low, high]), DOOR.frame)
  if (panels.length === 0 || !lowest) return []
  const panel = panels[leafPanel(opening, panels)]!
  const top = lowest[1]
  const fixed: Row[] = [
    { spans: panels.filter((one) => one !== panel), low: lowest[0], high: top },
    ...above.map(([low, high]): Row => ({ spans: panels, low, high })),
  ].filter(({ spans }) => spans.length > 0)
  const rows: Row[] = [{ spans: [panel], low: under, high: top }, ...fixed]
  const frame = isExternal
    ? frameIn(hole, seat, rows, under, kit)
    : kit.carve(band(hole, [[from, to]], whole, low, high, lean), rows.map((row) => band(hole, row.spans, { left: whole.left + DOOR.frame, right: whole.right - DOOR.frame }, row.low, row.high, leanOf(row, panels, lean))))

  const place = leafIn(whole, leaf?.side, glass === null ? DOOR.leaf : DOOR.glass)
  const [clearStart, clearEnd] = clearOf(hole, place.left, place.right)
  const [start, end] = [Math.max(panel[0], clearStart + DOOR.frame), Math.min(panel[1], clearEnd - DOOR.frame)]
  const middle = (start + end) / 2
  const leaves: Span[] = leaf?.double ? [[start, middle - DOOR.gap / 2], [middle + DOOR.gap / 2, end]] : [[start, end]]
  /** Where the handles are: beside the edges that open. */
  const near = (edge: number): Span => [edge - HANDLE.fromEdge - HANDLE.length, edge - HANDLE.fromEdge]
  const far = (edge: number): Span => [edge + HANDLE.fromEdge, edge + HANDLE.fromEdge + HANDLE.length]
  const grips = !leaf ? [] : leaf.double ? [near(leaves[0]![1]), far(leaves[1]![0])] : [leaf.hinge === 'start' ? near(end) : far(start)]
  const [bottom, height] = [low + HANDLE.above, HANDLE.height]
  const handles = bottom + height > top ? null : together([
    kit.carve(band(hole, grips, { left: place.left + HANDLE.proud, right: place.left }, bottom, bottom + height)),
    kit.carve(band(hole, grips, { left: place.right, right: place.right - HANDLE.proud }, bottom, bottom + height)),
  ])
  return [
    piece('frame', opaque, frame),
    ...leaves.map((span) => piece('leaf', glass ?? opaque, kit.carve(band(hole, [span], place, low, top)))),
    handles && { role: 'leaf', finish: null, colour: HANDLE.colour, ...handles },
    piece('glass', glass, glassIn(hole, fixed, middleOf(whole), FRAME.glass, kit)),
  ]
}

/** What is beside a jamb goes along with it. */
const leanOf = ({ spans }: Row, panels: readonly Span[], [start, end]: Lean): Lean => [spans[0] === panels[0] ? start : 0, spans.at(-1) === panels.at(-1) ? end : 0]

function leafIn(frame: Seat, side: 'left' | 'right' | undefined, depth: number): Seat {
  if (side === undefined) return centred(middleOf(frame), depth)
  return side === 'left'
    ? { left: frame.left - DOOR.recess, right: frame.left - DOOR.recess - depth }
    : { left: frame.right + DOOR.recess + depth, right: frame.right + DOOR.recess }
}
