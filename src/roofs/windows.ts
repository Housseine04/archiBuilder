import type { Point } from '../core/types'
import { NO_SLOPE, rectangle, slopeFrame } from './place'
import { heightOn, sinOf, type Slope } from './slopes'
import type { Answer, RoofForm, Spot, WindowForm, WindowHole } from './types'

/** A roof window in each limit between two layers: the same rectangle, that goes up the slope as it goes down through the layers. */
export interface Placed {
  hole: WindowHole
  outline: Point[]
  slopes: Slope[]
  shapes: Point[][]
}

export function placeWindow(form: RoofForm, own: WindowForm, depths: readonly number[]): Answer<Placed> {
  const frame = slopeFrame(form, own.side)
  if (!frame) return { ok: false, reason: `${own.name} ${NO_SLOPE}` }
  const [low, high] = [frame.climb(own.up), frame.climb(own.up + own.length)]
  if (low.run !== high.run) return { ok: false, reason: `${own.name} est à cheval sur deux pentes` }
  const slopes = depths.map((depth) => frame.slopes(depth)[low.run]!)
  const across = [own.position, own.position + own.width] as const
  const shift = (depth: number) => depth * sinOf(slopes[0]!.plane.slope)
  const shapes = depths.map((depth) => rectangle(frame, across, [low.inwards + shift(depth), high.inwards + shift(depth)]))
  const corners = (i: number) => shapes.at(i)!.map((point): Spot => [...point, heightOn(slopes.at(i)!.plane, point)]) as WindowHole['outside']
  return {
    ok: true, made: {
      slopes, shapes, hole: { id: own.id, outside: corners(0), inside: corners(-1) },
      outline: rectangle(frame, across, [low.inwards, high.inwards + shift(depths.at(-1)!)]),
    },
  }
}
