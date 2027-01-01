import type { Point } from '../core/types'
import { netOf, risen, type Footprint } from './footprint'
import { cancel, cross, distance, dot, minus, trace } from './net'
import type { Run, Side } from './rise'
import { kept, polygonsOf } from './rings'
import { cosOf, slopesOf, type Flat, type Line, type Slope } from './slopes'
import type { RoofForm, Surface } from './types'

/**
 * The surface that lies at a depth under the top, measured at right angles to each slope, over a given footprint.
 * Null when the slopes leave a part of it uncovered.
 */
export function sheetAt(form: RoofForm, print: Footprint, depth: number): Surface | null {
  const flats: Flat[] = []
  const sides = print.lines.map((line): Side => ({
    at: line.at, along: line.along, runs: runsOf(form, line, depth, flats), reaches: line.form?.gable === 0,
  }))
  const until = form.flatAbove === null ? Infinity : form.top + form.flatAbove - depth
  const flat: Flat = { side: null, run: 0, slope: 0, rise: [0, 0], level: until }
  const loops = print.loops.map((loop) => loop.map(({ point }) => print.points[point]!))
  const sloped = sides.filter(({ runs }, i) => runs.length > 0 && print.loops.some((loop) => loop.some(({ side }) => side === i)))
  if (sloped.length === 0) return [{ ...flat, level: form.top - depth }].flatMap((plane) => polygonsOf(loops).map((polygon) => ({ ...plane, polygon })))
  if (sloped.every((side) => isOnePlane(flats, side, sloped[0]!))) return leanTo(loops, sloped[0]!.runs.filter(({ from }, i) => i === 0 || from < until).map(({ face }) => flats[face]!), flat)

  const net = netOf(print.points)
  const { faces, rest } = risen(net, print.loops, sides, until)
  if (until === Infinity && rest.length > 0) return null
  const drawn = [...faces].map(([face, pieces]) => ({ plane: flats[face]!, loops: trace(net.points, cancel(pieces).kept).map((loop) => loop.map(({ from }) => from)) }))
  if (rest.length > 0) drawn.push({ plane: flat, loops: rest.map((loop) => loop.map(({ point }) => point)) })
  const needed = bends(net.points, drawn.flatMap(({ loops: own }) => own))
  return drawn.flatMap(({ plane, loops: own }) =>
    polygonsOf(own.map((loop) => loop.filter((spot) => needed.has(spot)).map((spot) => net.points[spot]!)).filter((loop) => loop.length > 2)).map((polygon) => ({ ...plane, polygon })))
}

/**
 * The surfaces at several depths, the first of which is 0, over one footprint. When every slope is the same, and no height is given
 * where something changes, they are one surface that goes down.
 */
export function sheetsAt(form: RoofForm, print: Footprint, depths: readonly number[]): Surface[] | null {
  const own = print.lines.flatMap(({ form: side }) => (side && side.slope !== null ? [side] : []))
  const isOne = form.flatAbove === null && own.every(({ slope, upper }) => !upper && slope === own[0]!.slope)
  const first = sheetAt(form, print, 0)
  const rest = depths.slice(1).map((depth) => {
    if (!isOne || !first) return sheetAt(form, print, depth)
    return first.map((plane) => ({ ...plane, level: plane.level - depth / cosOf(plane.slope) }))
  })
  return first && rest.every((surface) => surface !== null) ? [first, ...rest] : null
}

/** How a side goes inwards while the height rises. Its planes are added to `flats`. */
function runsOf(form: RoofForm, line: Line, depth: number, flats: Flat[]): Run[] {
  const [first, second] = slopesOf(form, line, depth)
  const run = ({ plane, tan, atOutline }: Slope, inwards: number): Run =>
    ({ from: atOutline + tan * inwards, offset: inwards - line.inwards, speed: 1 / tan, face: flats.push(plane) - 1 })
  if (!first) return []
  if (!second) return [run(first, line.inwards)]
  return second.from <= line.inwards ? [run(second, line.inwards)] : [run(first, line.inwards), run(second, second.from)]
}

const isOnePlane = (flats: readonly Flat[], a: Side, b: Side) => a.runs.length === b.runs.length && a.runs.every(({ face }, i) => {
  const [p, q] = [flats[face]!, flats[b.runs[i]!.face]!]
  return distance(p.rise, q.rise) < 1e-9 && Math.abs(p.level - q.level) < 1e-9
})

/** One slope covers the whole roof, also what is behind the side from which it rises. */
function leanTo(loops: Point[][], planes: Flat[], flat: Flat): Surface {
  const all = flat.level === Infinity ? planes : [...planes, flat]
  let rest = loops
  return all.flatMap((plane, i) => {
    const next = all[i + 1]
    let own = rest
    if (next) {
      // Both planes have the same height along a level line of the lower one.
      const change: Point = minus(next.rise, plane.rise)
      const length = Math.hypot(...change)
      const inwards: Point = [change[0] / length, change[1] / length]
      const at: Point = [(inwards[0] * (plane.level - next.level)) / length, (inwards[1] * (plane.level - next.level)) / length]
      const up = dot(plane.rise, inwards) > 0 ? inwards : ([-inwards[0], -inwards[1]] as Point)
      own = kept(rest, at, [-up[0], -up[1]])
      rest = kept(rest, at, up)
    }
    return polygonsOf(own).map((polygon) => ({ ...plane, polygon }))
  })
}

/** The points where a line turns or where several lines meet. The others say nothing. */
function bends(points: readonly Point[], loops: readonly number[][]): Set<number> {
  const around = new Map<number, Set<number>>()
  for (const loop of loops) {
    for (const [i, spot] of loop.entries()) {
      const next = loop[(i + 1) % loop.length]!
      around.set(spot, (around.get(spot) ?? new Set()).add(next))
      around.set(next, (around.get(next) ?? new Set()).add(spot))
    }
  }
  return new Set([...around].flatMap(([spot, others]) => {
    const [a, b] = [...others].map((other) => points[other]!)
    const at = points[spot]!
    const isStraight = others.size === 2 && Math.abs(cross(minus(at, a!), minus(b!, at))) < 1e-7 * distance(a!, b!) && dot(minus(at, a!), minus(b!, at)) > 0
    return isStraight ? [] : [spot]
  }))
}
