import type { Point } from '../core/types'
import { createMesh, type Side } from './mesh'
import { cross, distance, dot, leftOf, minus, moved, unit } from './net'
import { polygonsOf } from './rings'
import { heightOn } from './slopes'
import { split, turned, type Fan } from './split'
import type { Plane, Surface } from './types'

/** A part of the edge of a surface, with the surface on its left, and how far it goes inwards for each metre of depth. */
export interface Rim {
  from: Point
  to: Point
  pace: number
}

/** What ends a surface: a line on which its edge or an upright step stays. */
interface Limit {
  at: Point
  along: Point
  pace: number
}

/** A line that moves: inwards · point = at + pace × depth. */
interface Moving {
  inwards: Point
  at: number
  pace: number
}

/** A point that moves: at + pace × depth. */
interface Mover {
  at: Point
  pace: Point
}

/** Points and lines closer than this touch, in metres. */
const TOUCH = 1e-6
/** Heights closer than this are the same. */
const LEVEL = 1e-5
/** Depths closer than this are the same. */
const SOON = 1e-12
/** More changes than there are in the thickness of any roof. */
const CHANGES = 200

/**
 * What becomes of a surface when its planes go down and its edges go inwards, at some depths, from the least to the greatest. `falling`
 * is how far a plane goes down for each metre of depth. Every line between two planes moves with them, until an edge disappears: then the
 * planes around it meet in another way. So two of these surfaces are everywhere as far apart as the planes that are there. Null when
 * there is no other way to meet.
 */
export function sunk(top: Surface, rims: readonly Rim[], depths: readonly number[], falling: (plane: Plane) => number): Surface[] | null {
  const planes: Plane[] = []
  const limits: Limit[] = []
  const partOf = (plane: Plane) => {
    const same = planes.findIndex(({ rise, level }) => distance(rise, plane.rise) < 1e-9 && Math.abs(level - plane.level) < 1e-9)
    return same < 0 ? planes.push(plane) - 1 : same
  }
  const limitOf = (from: Point, to: Point) => {
    // An upright step goes on from the edge with which it is in line, and moves with it.
    const inLine = rims.filter((one) => isOnLine(from, lineOf(one)) && isOnLine(to, lineOf(one)))
    const rim = inLine.sort((a, b) => awayFrom(a, from, to) - awayFrom(b, from, to))[0]
    const pace = rim?.pace ?? 0
    const [at, end] = rim ? [rim.from, rim.to] : [from, to]
    const same = limits.findIndex((limit) => limit.pace === pace && Math.abs(cross(limit.along, unit(at, end))) < 1e-7 && isOnLine(at, limit))
    return same < 0 ? limits.push({ at, along: unit(at, end), pace }) - 1 : same
  }
  const facets = top.map((plane) => ({ part: partOf(plane), loops: [plane.polygon.outer, ...plane.polygon.holes] }))
  const touches = (one: number, other: number, ...ends: Point[]) => ends.every((point) => Math.abs(heightOn(planes[one]!, point) - heightOn(planes[other]!, point)) < LEVEL)
  const mesh = createMesh(facets, touches, limitOf)
  const falls = planes.map(falling)

  let depth = 0
  const born = new Map<number, number>()
  const cuts = new Map<number, number[]>()
  let movers = new Map<number, Mover>()

  /** Parts are planes, by number, or limits, by a number below 0. */
  const between = (one: number, other: number): Moving | null => {
    if (one < 0 && other < 0) return null
    if (one < 0) return between(other, one)
    if (other < 0) {
      const { at, along, pace } = limits[-1 - other]!
      return { inwards: leftOf(along), at: dot(at, leftOf(along)), pace }
    }
    const [p, q] = [planes[one]!, planes[other]!]
    const gain = minus(p.rise, q.rise)
    const size = Math.hypot(...gain)
    return size < 1e-9 ? null : { inwards: [gain[0] / size, gain[1] / size], at: (q.level - p.level) / size, pace: (falls[one]! - falls[other]!) / size }
  }
  const crossing = (lines: readonly Moving[]): Mover | null => {
    let best: readonly [Moving, Moving] | undefined
    let widest = 1e-6
    for (const [i, one] of lines.entries()) {
      for (const other of lines.slice(i + 1)) {
        const sine = Math.abs(cross(one.inwards, other.inwards))
        if (sine > widest) [best, widest] = [[one, other], sine]
      }
    }
    if (!best) return null
    const [{ inwards: a, ...one }, { inwards: b, ...other }] = best
    const sine = cross(a, b)
    const solved = (p: number, q: number): Point => [(p * b[1] - q * a[1]) / sine, (q * a[0] - p * b[0]) / sine]
    return { at: solved(one.at, other.at), pace: solved(one.pace, other.pace) }
  }
  const linesAround = (parts: readonly number[]) => parts.flatMap((part, i) => between(part, parts[(i + 1) % parts.length]!) ?? [])
  const isTogether = ({ pace }: Mover, lines: readonly Moving[]) => lines.every((line) => Math.abs(dot(line.inwards, pace) - line.pace) < 1e-7)

  const spotAt = (half: number, at = depth) => moved(movers.get(half)!.at, movers.get(half)!.pace, at)
  const endOf = (half: number) => mesh.next(half)
  const sidesAround = (half: number): { halves: number[]; parts: number[] } => {
    const halves = mesh.around(half)
    const [first, last] = [mesh.beside(halves[0]!), mesh.beside(mesh.before(halves.at(-1)!))]
    const ends = 'limit' in first && 'limit' in last ? [...new Set([-1 - last.limit, -1 - first.limit])] : []
    return { halves, parts: [...halves.map(mesh.part), ...ends] }
  }
  /** Finds how every point moves. False when one of them has no place. */
  const measure = (): boolean => {
    movers = new Map()
    for (const half of mesh.halves()) {
      if (movers.has(half)) continue
      const { halves, parts } = sidesAround(half)
      const mover = crossing(linesAround(parts))
      if (!mover) return false
      for (const own of halves) movers.set(own, mover)
    }
    return true
  }

  /** The direction in which an edge goes from its start, also when it has no length yet. */
  const wayOf = (from: number, to: number): Point => {
    const gap = minus(spotAt(to), spotAt(from))
    return Math.hypot(...gap) > TOUCH ? unit([0, 0], gap) : unit([0, 0], minus(movers.get(to)!.pace, movers.get(from)!.pace))
  }
  const comeApart = (parts: readonly number[], rays: readonly Point[], isThin: Fan['isThin']) =>
    split({ rays, isThin, meeting: (...three) => crossing(linesAround(three.map((i) => parts[i]!)))?.pace ?? null })

  /** Where one plane is twice around a point, it may go on between what is on both sides of it. False when it does not. */
  const loosen = (halves: readonly number[], parts: readonly number[], rays: readonly Point[]): boolean => {
    const isWithin = (ray: Point, from: Point, to: Point) => turned(from, ray) < turned(from, to)
    for (const [i, one] of halves.entries()) {
      for (const [k, other] of halves.slice(i + 1).entries()) {
        const j = i + 1 + k
        if (mesh.part(one) !== mesh.part(other)) continue
        const sides = [parts.slice(i, j), [...parts.slice(j), ...parts.slice(0, i)]].map(linesAround)
        const [a, b] = sides.map(crossing)
        if (!a && !b) continue
        // A point of a straight line is anywhere on it: nearest to the other point.
        const nearest = ([line]: readonly Moving[], { pace }: Mover) => moved(pace, line!.inwards, line!.pace - dot(line!.inwards, pace))
        const [p, q] = [a?.pace ?? nearest(sides[0]!, b!), b?.pace ?? nearest(sides[1]!, a!)]
        if (distance(p, q) < 1e-9 || !isWithin(unit(p, q), rays[j]!, rays[i + 1]!) || !isWithin(unit(q, p), rays[i]!, rays[(j + 1) % rays.length]!)) continue
        mesh.pinch(one, other)
        mesh.simplify()
        return measure()
      }
    }
    return false
  }

  /** Where more lines meet than can stay together, lets them come apart. False when they cannot. */
  const part = (): boolean => {
    const done = new Set<number>()
    const lines: Array<readonly [Side, Side]> = []
    for (const half of mesh.halves()) {
      if (done.has(half)) continue
      const { halves, parts } = sidesAround(half)
      for (const own of halves) done.add(own)
      if (parts.length < 4 || isTogether(movers.get(half)!, linesAround(parts))) continue
      const rays = halves.map((own) => wayOf(own, endOf(own)))
      const isOpen = parts.length > halves.length
      if (isOpen) rays.push(wayOf(half, mesh.before(halves.at(-1)!)))
      const outside = isOpen ? turned(rays.at(-1)!, rays[0]!) : 0
      const away = isOpen ? rotated(rays.at(-1)!, outside / 2) : undefined
      if (away && parts.length > halves.length + 1) rays.push(away)
      const isStep = (i: number, ray: Point) => i >= halves.length && dot(ray, rays[i === halves.length ? i : 0]!) > 0
      // An upright step ends somewhere on its line. Only when nothing else is left, one goes on from the edge in line with it, or a new one starts there.
      let ways = comeApart(parts, rays, (i, ray) => outside === 0 && isStep(i, ray)) ?? comeApart(parts, rays, isStep)
      if (!ways && away && outside > 0) {
        const step = -1 - (limits.push({ at: spotAt(half), along: away, pace: 0 }) - 1)
        parts.splice(halves.length, parts.length, parts[halves.length]!, step, parts.at(-1)!)
        ways = comeApart(parts, [...rays.slice(0, halves.length + 1), away, away], (i, ray) => parts[i] === step && dot(ray, away) > 0)
      }
      if (!ways) return loosen(halves, parts, rays) && part()
      const sideOf = (i: number, j: number): Side => (i < halves.length ? { half: halves[i]!, order: (j - i + parts.length) % parts.length } : { limit: -1 - parts[i]! })
      lines.push(...ways.map(([i, j]) => [sideOf(i, j), sideOf(j, i)] as const))
    }
    for (const own of mesh.open(lines)) born.set(own, depth)
    return lines.length === 0 || measure()
  }

  /** The depth at which an edge has no length. */
  const closing = (half: number): number => {
    const [from, to] = [movers.get(half)!, movers.get(endOf(half))!]
    const [gap, pace] = [minus(to.at, from.at), minus(to.pace, from.pace)]
    const size = dot(pace, pace)
    return size < 1e-18 ? Infinity : -dot(gap, pace) / size
  }
  /** The depth at which an inner corner of a part reaches another edge of the same part. */
  const reaching = (half: number, edge: number): number => {
    if (edge === half || edge === mesh.before(half) || mesh.part(edge) !== mesh.part(half)) return Infinity
    const beside = mesh.beside(edge)
    const line = between(mesh.part(edge), 'half' in beside ? mesh.part(beside.half) : -1 - beside.limit)!
    const inwards = dot(leftOf(wayOf(edge, endOf(edge))), line.inwards) > 0 ? 1 : -1
    const { at, pace } = movers.get(half)!
    const far = inwards * (dot(line.inwards, at) - line.at)
    const closer = inwards * (dot(line.inwards, pace) - line.pace)
    const when = -far / closer
    if (closer > -SOON || far + closer * depth < TOUCH) return Infinity
    const [point, start, end] = [spotAt(half, when), spotAt(edge, when), spotAt(endOf(edge), when)]
    return distance(start, point) + distance(point, end) < distance(start, end) + TOUCH ? when : Infinity
  }
  const inner = () => mesh.halves().filter((half) => cross(wayOf(mesh.before(half), half), wayOf(half, endOf(half))) < 0)
  const nextChange = (until: number): number => {
    let next = until
    const edges = mesh.halves()
    for (const half of edges) {
      const at = closing(half)
      if (at > depth + SOON) next = Math.min(next, at)
    }
    for (const half of inner()) for (const edge of edges) next = Math.min(next, reaching(half, edge))
    return next
  }

  const isShort = (half: number) => distance(spotAt(half), spotAt(endOf(half))) < TOUCH
  /** Whether only edges without length are between the points where two halves start. */
  const isJoined = (one: number, other: number): boolean => {
    const reached = new Set([one])
    for (const half of reached) {
      for (const own of mesh.around(half)) reached.add(own)
      if (isShort(half)) reached.add(endOf(half))
      if (isShort(mesh.before(half))) reached.add(mesh.before(half))
    }
    return reached.has(other)
  }

  /** Makes one point of an inner corner and the edge that it reached, which another corner may have cut before. False when that has no place. */
  const touch = (half: number, edge: number): boolean => {
    const point = spotAt(half)
    const piece = [edge, ...(cuts.get(edge) ?? [])].find((one) => distance(spotAt(one), point) + distance(point, spotAt(endOf(one))) < distance(spotAt(one), spotAt(endOf(one))) + 2 * TOUCH)
    if (piece === undefined) return true
    let other = [piece, endOf(piece)].find((one) => distance(spotAt(one), point) < TOUCH)
    if (other !== undefined && isJoined(half, other)) return true
    if (other === undefined) cuts.set(edge, [...(cuts.get(edge) ?? []), other = mesh.cut(piece)])
    mesh.pinch(half, other)
    return measure()
  }

  /** What touches at the present depth becomes one point. */
  const join = () => {
    const isClosed = (half: number) => born.get(half) !== depth && isShort(half)
    for (let half = mesh.halves().find(isClosed); half !== undefined; half = mesh.halves().find(isClosed)) mesh.close(half)
    mesh.simplify()
  }

  const surfaceAt = (): Surface => {
    const loops = planes.map((): Point[][] => [])
    const done = new Set<number>()
    for (const first of mesh.halves()) {
      const loop: Point[] = []
      for (let half = first; !done.has(half); half = mesh.next(half)) {
        done.add(half)
        loop.push(spotAt(half))
      }
      const around = withoutSpikes(loop)
      if (around.length > 2) loops[mesh.part(first)]!.push(around)
    }
    return planes.flatMap((plane, i) => polygonsOf(loops[i]!).map((polygon) => ({ ...plane, level: plane.level - depth * falls[i]!, polygon })))
  }

  mesh.simplify()
  if (!measure() || !part()) return null
  const surfaces: Surface[] = []
  let left = CHANGES
  for (const until of depths) {
    for (let next = nextChange(until); next < until; next = nextChange(until)) {
      if (left-- === 0) return null
      const reached = inner().flatMap((half) => mesh.halves().flatMap((edge) => (reaching(half, edge) <= next + SOON ? [[half, edge] as const] : [])))
      depth = next
      for (const [half, edge] of reached) if (!touch(half, edge)) return null
      join()
      if (!measure() || !part()) return null
    }
    depth = until
    surfaces.push(surfaceAt())
  }
  return surfaces
}

const rotated = ([x, y]: Point, angle: number): Point => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)]

/** A loop without the points that are twice at one place, or from which it goes back along the line on which it came. */
function withoutSpikes(loop: readonly Point[]): Point[] {
  const rest = [...loop]
  const isNothing = (point: Point, i: number) => {
    const [before, after] = [minus(rest.at(i - 1)!, point), minus(rest[(i + 1) % rest.length]!, point)]
    const size = Math.hypot(...before)
    return size < TOUCH || (Math.abs(cross(before, after)) < TOUCH * size && dot(before, after) > 0)
  }
  for (let i = rest.findIndex(isNothing); i >= 0 && rest.length > 1; i = rest.findIndex(isNothing)) rest.splice(i, 1)
  return rest
}

const isOnLine = (point: Point, { at, along }: Pick<Limit, 'at' | 'along'>) => Math.abs(cross(along, minus(point, at))) < 2 * TOUCH

const lineOf = ({ from, to }: Rim) => ({ at: from, along: unit(from, to) })

/** How far a piece of a line is from a rim on the same line. */
function awayFrom({ from, to }: Rim, ...ends: Point[]): number {
  const places = ends.map((point) => dot(minus(point, from), unit(from, to)))
  return Math.max(0, Math.min(...places) - distance(from, to), -Math.max(...places)) + (places[0]! < places[1]! ? 0 : TOUCH)
}
