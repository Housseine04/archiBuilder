import type { Point } from '../core/types'
import { createNet, distance, leftOf, moved, unit, type Net } from './net'
import { rise, type Corner, type Run, type Side } from './rise'
import type { Line } from './slopes'
import type { RoofForm } from './types'

/** The edge of a roof, seen from above. Each corner starts the line that it names. */
export interface Footprint {
  points: Point[]
  loops: Corner[][]
  lines: Line[]
}

/** The outline, with its overhangs. An overhang closes the places that are too narrow for it. */
export function footprintOf(form: RoofForm): Footprint {
  const net = createNet()
  const lines: Line[] = []
  const loops = form.rings.map(({ points, sides }) => {
    const corners = points.map((point, i): Corner => {
      const line: Line = { at: point, along: unit(point, points[(i + 1) % points.length]!), side: sides[i]!, form: form.sides.get(sides[i]!) ?? null, inwards: 0 }
      const same = lines.findIndex((other) => isOneLine(line, other) && JSON.stringify(line.form) === JSON.stringify(other.form))
      return { point: net.id(point), side: same < 0 ? lines.push(line) - 1 : same }
    })
    return corners.filter(({ side }, i) => side !== corners.at(i - 1)!.side)
  })
  return pushed({ points: net.points, loops, lines }, ({ form: own }) => -(own?.overhang ?? 0))
}

/** The same edge with every line moved inwards, or outwards when the distances are negative. They all have the same sign. */
export function pushed(print: Footprint, by: (line: Line) => number): Footprint {
  const distances = print.lines.map(by)
  if (distances.every((distance) => distance === 0)) return print
  const isOut = distances.some((distance) => distance < 0)
  const net = netOf(print.points)
  const sides = print.lines.map(({ at, along }, i): Side => ({
    at, along: isOut ? [-along[0], -along[1]] : along, reaches: false,
    runs: distances[i] === 0 ? [] : [{ from: 0, offset: 0, speed: Math.abs(distances[i]!), face: 0 }],
  }))
  const { rest, sides: all } = risen(net, isOut ? print.loops.map(turned) : print.loops, sides, 1)
  const lines = all.map(({ at, along }, i): Line => {
    const line = print.lines[i]
    if (!line) return { at, along: isOut ? [-along[0], -along[1]] : along, side: null, form: null, inwards: 0 }
    return { ...line, at: moved(at, leftOf(line.along), distances[i]!), inwards: line.inwards + distances[i]! }
  })
  return { points: net.points, loops: isOut ? rest.map(turned) : rest, lines }
}

/** The same loop, run the other way round. */
const turned = (loop: readonly Corner[]): Corner[] =>
  loop.map(({ side }, i) => ({ point: loop[(i + 1) % loop.length]!.point, side })).reverse()

export function netOf(points: readonly Point[]): Net {
  const net = createNet()
  for (const point of points) net.id(point)
  return net
}

/** As `rise`, for sides of which several may be on one line and do the same. */
export function risen(net: Net, loops: readonly Corner[][], sides: readonly Side[], until: number) {
  const first = sides.map((side, i) => sides.findIndex((other, k) => k === i || (isOneLine(side, other) && haveSameRuns(side.runs, other.runs) && side.reaches === other.reaches)))
  return rise(net, loops.map((loop) => loop.map(({ point, side }) => ({ point, side: first[side]! }))), sides, until)
}

const isOneLine = (a: Pick<Side, 'at' | 'along'>, b: Pick<Side, 'at' | 'along'>) =>
  distance(a.along, b.along) < 1e-7 && Math.abs((b.at[0] - a.at[0]) * a.along[1] - (b.at[1] - a.at[1]) * a.along[0]) < 1e-6

const haveSameRuns = (a: readonly Run[], b: readonly Run[]) => a.length === b.length && a.every(({ from, offset, speed }, i) =>
  Math.abs(from - b[i]!.from) < 1e-9 && Math.abs(offset - b[i]!.offset) < 1e-9 && Math.abs(speed - b[i]!.speed) < 1e-9)
