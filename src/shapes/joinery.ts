import type { Id, Opening, Path } from '../core/types'
import { DOOR, FRAME, HANDLE } from './display'
import { together, type Block, type Kit, type Volume } from './kit'
import type { Looks } from './reading'
import { ribbon } from './ribbon'
import type { Piece, PieceRole } from './types'

/** An opening in a wall: between two distances along its path, and between two heights. */
export interface Hole {
  path: Path
  from: number
  to: number
  low: number
  high: number
}

/** Two distances to the left of the path. */
export interface Seat {
  left: number
  right: number
}

/** Two distances along the path. */
type Span = readonly [start: number, end: number]

const piece = (role: PieceRole, finish: Id | null, volume: Volume | null): Piece | null => volume && { role, finish, ...volume }

const centred = (at: number, depth: number): Seat => ({ left: at + depth / 2, right: at - depth / 2 })

const band = ({ path }: Hole, spans: readonly Span[], { left, right }: Seat, low: number, high: number): Block =>
  ({ polygons: spans.flatMap(([start, end]) => ribbon(path, start, end, left, right) ?? []), low, high })

/** A frame around equal panels of glass. It fills the seat with a thin edge when the seat is deeper than the frame. */
export function windowPieces(hole: Hole, seat: Seat, count: number, { opaque, glass }: Looks, kit: Kit): Array<Piece | null> {
  const { from, to, low, high } = hole
  const { width } = FRAME
  const clear = (to - from - (count + 1) * width) / count
  const panels = Array.from({ length: count }, (_, i) => from + width + i * (clear + width)).map((start): Span => [start, start + clear])
  return [
    piece('frame', opaque, frameIn(hole, seat, panels, width, low + width, kit)),
    piece('glass', glass, kit.carve(band(hole, panels, centred((seat.left + seat.right) / 2, FRAME.glass), low + width, high - width))),
  ]
}

function frameIn(hole: Hole, seat: Seat, panels: readonly Span[], width: number, bottom: number, kit: Kit): Volume | null {
  const { from, to, low, high } = hole
  const frame = centred((seat.left + seat.right) / 2, FRAME.depth)
  const edge = { left: Math.max(seat.left, frame.left), right: Math.min(seat.right, frame.right) }
  // Further than the edge on both sides, so that what is cut goes through.
  const through = { left: edge.left + width, right: edge.right - width }
  const { lining } = FRAME
  const inside = (depth: Seat) => band(hole, [[from + lining, to - lining]], depth, bottom < low ? bottom : low + lining, high - lining)
  return kit.carve(band(hole, [[from, to]], edge, low, high), [
    band(hole, panels, through, bottom, high - width),
    ...(edge.left > frame.left ? [inside({ left: through.left, right: frame.left })] : []),
    ...(edge.right < frame.right ? [inside({ left: frame.right, right: through.right })] : []),
  ])
}

/** A frame without a bottom, and closed leaves near the face towards which they open. */
export function doorPieces(hole: Hole, seat: Seat, isExternal: boolean, leaf: Opening['leaf'], { opaque, glass }: Looks, kit: Kit): Array<Piece | null> {
  const { from, to, low, high } = hole
  const [start, end, top] = [from + DOOR.frame, to - DOOR.frame, high - DOOR.frame]
  const under = low - DOOR.frame
  // Inside, the frame covers the whole thickness of the wall and stands a little out of it.
  const whole = { left: seat.left + DOOR.proud, right: seat.right - DOOR.proud }
  const frame = isExternal
    ? frameIn(hole, seat, [[start, end]], DOOR.frame, under, kit)
    : kit.carve(band(hole, [[from, to]], whole, low, high), [band(hole, [[start, end]], { left: whole.left + DOOR.frame, right: whole.right - DOOR.frame }, under, top)])

  const place = leafIn(isExternal ? centred((seat.left + seat.right) / 2, FRAME.depth) : whole, leaf?.side, glass === null ? DOOR.leaf : DOOR.glass)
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
  ]
}

function leafIn(frame: Seat, side: 'left' | 'right' | undefined, depth: number): Seat {
  if (side === undefined) return centred((frame.left + frame.right) / 2, depth)
  return side === 'left'
    ? { left: frame.left - DOOR.recess, right: frame.left - DOOR.recess - depth }
    : { left: frame.right + DOOR.recess + depth, right: frame.right + DOOR.recess }
}
