import type { Point } from '../core/types'
import { area, signedArea } from '../plan/polygon'
import { isOneLine, netOf, outlineOf, outside, outwards, pushed, rimsOf, reversed, type Footprint } from './footprint'
import { cancel, cross, cutAt, distance, dot, leftOf, minus, SAME, trace, type Net, type Piece } from './net'
import { rise, type Corner, type Run } from './rise'
import { kept, polygonsOf } from './rings'
import { sunk } from './sink'
import { slopesOf, tanOf, type Drawn, type Flat, type Line } from './slopes'
import type { Answer, Plane, RoofForm, Surface } from './types'

export interface Top {
  surface: Surface
  /** Its edge, with the overhangs. */
  print: Footprint
  /** Names the sides from which the planes of a surface under it rise. */
  named(surface: Surface): Surface
}

/** A plane, and the sides from which it rises. */
interface Face {
  plane: Flat
  drawn: readonly Drawn[]
  at: Point
  along: Point
}

/**
 * The top of a roof. All its sides start from the outline, at one height. What is further out is added after that: the planes go on
 * downwards as far as the eaves.
 */
export function topOf(form: RoofForm): Answer<Top> {
  const outline = outlineOf(form)
  const print = pushed(outline, overhangOf)
  const faces: Face[] = []
  const runs = outline.lines.map((line) => runsOf(form, line, faces))
  const until = form.flatAbove === null ? Infinity : form.top + form.flatAbove
  const flat: Flat = { sides: [], run: 0, slope: 0, rise: [0, 0], level: until }
  const sloped = runs.filter((own) => own.length > 0)
  if (sloped.length === 0 || sloped.every((own) => own.map(({ face }) => face).join() === sloped[0]!.map(({ face }) => face).join())) {
    const planes = sloped.length === 0 ? [] : sloped[0]!.filter(({ from }, i) => i === 0 || from < until).map(({ face }) => faces[face!]!)
    const loops = loopsOf(print)
    const surface = planes.length === 0 ? polygonsOf(loops).map((polygon) => ({ ...flat, level: form.top, polygon })) : leanTo(loops, planes, flat)
    return { ok: true, made: { print, surface, named: (own) => own } }
  }

  const inner = raised(outline, runs, until)
  if (until === Infinity && inner.rest.length > 0) return { ok: false, reason: "une partie de sa surface n'est couverte par aucune pente" }
  const named = (surface: Surface) => surface.map((plane) => {
    const face = faces.find((one) => one.plane.run === plane.run && one.plane.rise === plane.rise)
    return face ? { ...plane, sides: risersOf(face, plane) } : plane
  })
  const surface = surfaceOf(inner, faces, flat)
  const answer = (own: Surface): Answer<Top> => ({ ok: true, made: { print, surface: named(own), named } })
  if (print === outline) return answer(surface)
  // An overhang that closes a narrow place would lay planes over each other.
  const [wider] = sunk(surface, rimsOf(outline, (line) => -overhangOf(line)), [1], () => 0) ?? []
  if (wider && covers(wider, print)) return answer(wider)

  const start = pushed(outline, levelOf)
  const whole = falling(start === outline ? inner : raised(start, start.lines.map((line) => runsOf(form, line, faces)), until))
  const lower = surfaceOf(whole, faces, flat)
  return covers(lower, print) ? answer(lower) : { ok: false, reason: 'ses débords se rejoignent dans un endroit trop étroit' }
}

/** What the sides of an edge draw as they go inwards, and what is left in the middle at the last height. */
interface Raised {
  edge: Footprint
  net: Net
  runs: ReadonlyArray<readonly Run[]>
  pieces: ReadonlyMap<number, Piece[]>
  rest: ReadonlyArray<readonly Corner[]>
}

function raised(edge: Footprint, runs: Raised['runs'], until: number): Raised {
  const net = netOf(edge.points)
  const { faces, rest } = rise(net, edge.loops, edge.lines.map((line, i) => ({ at: line.at, along: line.along, runs: runs[i]!, front: line.front, span: spanOf(edge.lines, line) })), until)
  return { edge, net, runs, pieces: faces, rest }
}

/** Whether a surface covers all that is inside an edge, once. */
function covers(surface: Surface, print: Footprint): boolean {
  const net = netOf(print.points)
  const rings = surface.flatMap(({ polygon }) => [polygon.outer, ...polygon.holes]).map((ring) => ring.map((point) => net.id(point)))
  const spots = [...new Set(rings.flat())]
  const { kept: edge } = cancel(rings.flatMap((ring) => ring.flatMap((from, i) => cutAt(net.points, spots, from, ring[(i + 1) % ring.length]!))))
  const lengthOf = (loop: readonly Point[]) => loop.reduce((total, point, i) => total + distance(point, loop[(i + 1) % loop.length]!), 0)
  const loops = loopsOf(print)
  const [length, size] = [lengthOf, signedArea].map((measure) => loops.reduce((total, loop) => total + measure(loop), 0)) as [number, number]
  return Math.abs(edge.reduce((rest, { from, to }) => rest - distance(net.points[from]!, net.points[to]!), length)) < 1e-4
    && Math.abs(surface.reduce((rest, { polygon }) => rest - area(polygon), size)) < 1e-6 * size
}

const overhangOf = ({ form }: Line) => form?.overhang ?? 0

/** How far a side goes outwards at the height of the outline: a gable does not go down. */
const levelOf = ({ form }: Line) => (!form ? 0 : form.slope === null ? form.overhang : Math.min(form.overhang, form.gable / tanOf(form.slope)))

/**
 * The same with what is lower than the outline, for overhangs that close a place that is too narrow for them: what the sides draw as
 * they go outwards, each of them as far as its eaves.
 */
function falling({ edge, net, runs, pieces, rest }: Raised): Raised {
  const distances = edge.lines.map((line) => overhangOf(line) - levelOf(line))
  const downs = distances.map((distance, i): Run[] => {
    const [first] = runs[i]!
    return distance === 0 || !first ? [{ from: 0, offset: 0, speed: 0 }]
      : [{ ...first, from: 0, offset: 0 }, { from: distance / first.speed, offset: distance, speed: 0 }]
  })
  const until = Math.max(...downs.map((own) => own.at(-1)!.from))
  const outer = rise(net, edge.loops.map(reversed), edge.lines.map((line, i) => outwards(line, downs[i]!, spanOf(edge.lines, line))), until)
  const all = new Map(pieces)
  for (const [face, own] of outer.faces) all.set(face, [...(all.get(face) ?? []), ...own])
  return { edge: outside(net, edge.lines, outer.rest, outer.sides, distances), net, runs, pieces: all, rest }
}

const loopsOf = ({ points, loops }: Footprint) => loops.map((loop) => loop.map(({ point }) => points[point]!))

/** How far apart the ends of what was drawn on a line with its slope are. */
function spanOf(lines: readonly Line[], line: Line): number {
  const drawn = lines.flatMap((other) => (other.form?.slope === line.form?.slope && isOneLine(line, other) ? other.drawn : []))
  return Math.max(...drawn.map(({ to }) => to)) - Math.min(...drawn.map(({ from }) => from))
}

/** How a side goes inwards while the height rises. Its planes are added to `faces`, once for all the sides that are in one plane. */
function runsOf(form: RoofForm, line: Line, faces: Face[]): Run[] {
  const [first, second] = slopesOf(form, line, 0)
  const faceOf = (plane: Flat) => {
    const same = faces.findIndex((face) => face.plane.run === plane.run && isOnePlane(face.plane, plane))
    if (same < 0) return faces.push({ plane, drawn: line.drawn, at: line.at, along: line.along }) - 1
    faces[same] = { ...faces[same]!, drawn: [...faces[same]!.drawn, ...line.drawn] }
    return same
  }
  const run = ({ plane, tan, atOutline }: NonNullable<typeof first>, inwards: number): Run =>
    ({ from: atOutline + tan * inwards, offset: inwards - line.inwards, speed: 1 / tan, face: faceOf(plane) })
  if (!first) return []
  if (!second) return [run(first, line.inwards)]
  return second.from <= line.inwards ? [run(second, line.inwards)] : [run(first, line.inwards), run(second, second.from)]
}

const isOnePlane = (a: Flat, b: Flat) => distance(a.rise, b.rise) < 1e-9 && Math.abs(a.level - b.level) < 1e-9

function surfaceOf({ net, pieces, rest }: Raised, faces: readonly Face[], flat: Flat): Surface {
  const drawn = [...pieces].map(([face, own]) => ({ face: faces[face], loops: trace(net.points, cancel(own).kept).map((loop) => loop.map(({ from }) => from)) }))
  if (rest.length > 0) drawn.push({ face: undefined, loops: rest.map((loop) => loop.map(({ point }) => point)) })
  const needed = bends(net.points, drawn.flatMap(({ loops }) => loops))
  return drawn.flatMap(({ face, loops }) =>
    polygonsOf(loops.map((loop) => loop.filter((spot) => needed.has(spot)).map((spot) => net.points[spot]!)).filter((loop) => loop.length > 2))
      .map((polygon) => ({ ...(face?.plane ?? flat), polygon })))
}

/** Of the sides that are in one plane, those over which a part of it starts, or which it crosses. */
function risersOf({ drawn, along, at }: Face, plane: Plane): number[] {
  const all = [...new Set(drawn.map(({ side }) => side))]
  if (all.length < 2) return all
  const inwards = leftOf(along)
  const spots = [plane.polygon.outer, ...plane.polygon.holes].map((ring) => ring.map((point): Point => [dot(point, along), dot(minus(point, at), inwards)]))
  const edges = spots.flatMap((ring) => ring.map((a, i) => [a, ring[(i + 1) % ring.length]!] as const))
  const feet = edges.filter(([a, b]) => Math.abs(a[1] - b[1]) < SAME && b[0] > a[0]).map(([a, b]) => [a[0], b[0]] as const)
  const crossed = edges.flatMap(([a, b]) => (a[1] > SAME !== b[1] > SAME ? [a[0] + ((b[0] - a[0]) * (SAME - a[1])) / (b[1] - a[1])] : [])).sort((a, b) => a - b)
  for (let i = 1; i < crossed.length; i += 2) feet.push([crossed[i - 1]!, crossed[i]!])
  const over = drawn.filter(({ from, to }) => feet.some(([start, end]) => Math.min(to, end) - Math.max(from, start) > SAME)).map(({ side }) => side)
  return over.length > 0 ? [...new Set(over)] : all
}

/** One slope covers the whole roof, also what is behind the side from which it rises. */
function leanTo(loops: Point[][], faces: readonly Face[], flat: Flat): Surface {
  const all = faces.map(({ plane, drawn }): Flat => ({ ...plane, sides: [...new Set(drawn.map(({ side }) => side))] }))
  if (flat.level < Infinity) all.push(flat)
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
