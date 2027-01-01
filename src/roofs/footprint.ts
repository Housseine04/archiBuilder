import type { Point } from '../core/types'
import { createNet, distance, dot, leftOf, moved, unit, type Net } from './net'
import { rise, type Corner, type Side } from './rise'
import type { Rim } from './sink'
import type { Line } from './slopes'
import type { RoofForm } from './types'

/** The edge of a roof, seen from above. Each corner starts the line that it names. */
export interface Footprint {
  points: Point[]
  loops: Corner[][]
  lines: Line[]
}

/** Neighbours are on one straight front when one of them turns away by less for each metre: nobody draws a corner of 1 cm in 1 m. */
const IN_LINE = 0.01

/** The outline as it was drawn. */
export function outlineOf(form: RoofForm): Footprint {
  const net = createNet()
  const lines: Line[] = []
  const loops = form.rings.map(({ points, sides }) => {
    const corners = points.map((at, i): Corner => {
      const end = points[(i + 1) % points.length]!
      const along = unit(at, end)
      const drawn = { side: sides[i]!, from: dot(at, along), to: dot(end, along) }
      const front = lines.find((other) => isOneLine({ at, along }, other))?.front ?? lines.length
      const line: Line = { at, along, drawn: [drawn], form: form.sides.get(drawn.side) ?? null, front, inwards: 0 }
      const same = lines.findIndex((other) => isOneLine(line, other) && JSON.stringify(line.form) === JSON.stringify(other.form))
      if (same >= 0) lines[same] = { ...lines[same]!, drawn: [...lines[same]!.drawn, drawn] }
      return { point: net.id(at), side: same < 0 ? lines.push(line) - 1 : same }
    })
    return corners.filter(({ side }, i) => side !== corners.at(i - 1)!.side)
  })
  for (const loop of loops) {
    for (const [i, { side }] of loop.entries()) {
      const [one, other] = [lines[loop.at(i - 1)!.side]!, lines[side]!]
      const { front } = other
      if (distance(one.along, other.along) < IN_LINE) for (const line of lines) if (line.front === front) line.front = one.front
    }
  }
  return { points: net.points, loops, lines }
}

/** The same edge with every line moved outwards, by distances that are not negative. This closes the places that are too narrow for it. */
export function pushed(print: Footprint, by: (line: Line) => number): Footprint {
  const distances = print.lines.map(by)
  if (distances.every((distance) => distance === 0)) return print
  const net = netOf(print.points)
  const sides = print.lines.map((line, i) => outwards(line, distances[i] === 0 ? [] : [{ from: 0, offset: 0, speed: distances[i]! }]))
  const { rest, sides: all } = rise(net, print.loops.map(reversed), sides, 1)
  return outside(net, print.lines, rest, all, distances)
}

/** The parts of an edge, and how far each of them is to go inwards. */
export const rimsOf = ({ points, loops, lines }: Footprint, pace: (line: Line) => number): Rim[] => loops.flatMap((loop) => loop.map(({ point, side }, i) =>
  ({ from: points[point]!, to: points[loop[(i + 1) % loop.length]!.point]!, pace: pace(lines[side]!) })))

/** A line as a side that moves away from the roof. */
export const outwards = ({ at, along, front }: Line, runs: Side['runs'], span = 0): Side => ({ at, along: [-along[0], -along[1]], runs, front, span })

/** What is left of the outside of a roof, as the edge of this roof, when its lines have moved outwards by some distances. */
export function outside(net: Net, lines: readonly Line[], rest: readonly Corner[][], sides: readonly Side[], distances: readonly number[]): Footprint {
  return {
    points: net.points, loops: rest.map(reversed),
    lines: sides.map(({ at, along }, i): Line => {
      const line = lines[i]
      if (!line) return { at, along: [-along[0], -along[1]], drawn: [], form: null, front: null, inwards: 0 }
      return { ...line, at: moved(line.at, leftOf(line.along), -distances[i]!), inwards: line.inwards - distances[i]! }
    }),
  }
}

/** The same loop, run the other way round. */
export const reversed = (loop: readonly Corner[]): Corner[] =>
  loop.map(({ side }, i) => ({ point: loop[(i + 1) % loop.length]!.point, side })).reverse()

export function netOf(points: readonly Point[]): Net {
  const net = createNet()
  for (const point of points) net.id(point)
  return net
}

export const isOneLine = (a: Pick<Side, 'at' | 'along'>, b: Pick<Side, 'at' | 'along'>) =>
  distance(a.along, b.along) < 1e-7 && Math.abs((b.at[0] - a.at[0]) * a.along[1] - (b.at[1] - a.at[1]) * a.along[0]) < 1e-6
