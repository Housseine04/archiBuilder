import { FRAME } from '../shapes/display'
import type { Volume } from '../shapes/types'
import type { Spot, WindowHole } from './types'

/** The frame and the glass of a roof window, flush with the top of the roof. */
export function glazing({ outside, inside }: WindowHole): { frame: Volume; glass: Volume } {
  const [a, b, , d] = outside
  const across = unit(a, b)
  const up = unit(a, d)
  const down = unit(a, inside[0])
  const ring = (edge: number, depth: number) => outside.map((corner, i) => {
    const [right, high] = [i === 1 || i === 2 ? -edge : edge, i > 1 ? -edge : edge]
    return corner.map((value, axis) => value + across[axis]! * right + up[axis]! * high + down[axis]! * depth) as unknown as Spot
  })
  const middle = (FRAME.depth - FRAME.glass) / 2
  const frame = [ring(0, 0), ring(0, FRAME.depth), ring(FRAME.width, FRAME.depth), ring(FRAME.width, 0)]
  const glass = [ring(FRAME.width, middle), ring(FRAME.width, middle + FRAME.glass)]
  return {
    frame: volume(frame, frame.flatMap((_, i) => band(i, (i + 1) % 4))),
    glass: volume(glass, [...band(0, 1), 0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]),
  }
}

/** The faces between two loops of four corners: outwards when the second one is lower. */
const band = (top: number, bottom: number) => [0, 1, 2, 3].flatMap((i) => {
  const [a, b, c, d] = [4 * top + i, 4 * top + ((i + 1) % 4), 4 * bottom + i, 4 * bottom + ((i + 1) % 4)]
  return [c, d, b, c, b, a]
})

const volume = (rings: Spot[][], indices: number[]): Volume => ({ positions: new Float32Array(rings.flat(2)), indices: new Uint32Array(indices) })

function unit(from: Spot, to: Spot): Spot {
  const along = to.map((value, axis) => value - from[axis]!)
  return along.map((value) => value / Math.hypot(...along)) as unknown as Spot
}
