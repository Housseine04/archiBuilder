import type { Point } from '../core/types'
import type { Polygon } from '../plan/polygon'
import type { Volume } from '../shapes/types'
import { apart } from './apart'
import { fill, fillSpace } from './fill'
import { createNet, cutAt, dot, minus, SAME, unit, wayFrom } from './net'
import { heightOn } from './slopes'
import type { Plane, Spot, Surface } from './types'

/** Heights closer than this are the same, in metres. */
const LEVEL = 1e-5

/** Two loops with as many corners, around a surface or around a hole in it, between which the sides of a volume are not upright. */
export interface Rims {
  top: readonly Point[]
  bottom: readonly Point[]
}

interface Edge {
  from: number
  to: number
  plane: Plane
}

/** What touches a piece of line from its left and from its right. */
interface Beside {
  left?: Plane
  right?: Plane
}

/**
 * The closed volume between two surfaces. They cover the same place, except inside or outside of `rims`. Where a surface has an
 * upright step, the volume stops on both sides of it.
 */
export function between(top: Surface, bottom: Surface, rims: readonly Rims[] = []): Volume {
  const net = createNet()
  const positions: number[] = []
  const triangles: number[] = []
  /** The points of the volume above each other, by plan point. */
  const columns = new Map<number, number[]>()
  const vertex = (spot: number, height: number): number => {
    const column = columns.get(spot) ?? []
    columns.set(spot, column)
    const same = column.find((one) => Math.abs(positions[3 * one + 2]! - height) < LEVEL)
    if (same !== undefined) return same
    const [x, y] = net.points[spot]!
    const own = positions.push(x, y, height) / 3 - 1
    column.push(own)
    return own
  }
  const on = (plane: Plane, spot: number) => heightOn(plane, net.points[spot]!)

  const surfaces = [top, bottom].map((surface) => surface.map((plane) => ({
    plane, rings: [plane.polygon.outer, ...plane.polygon.holes].map((ring) => ring.map((point) => net.id(point))),
  })))
  const open = surfaces.map((facets) => {
    const edges = facets.flatMap(({ plane, rings }) => rings.flatMap((ring) => ring.map((from, i): Edge => ({ from, to: ring[(i + 1) % ring.length]!, plane }))))
    const known = new Map(edges.map((edge) => [wayFrom(edge.from, edge.to), edge]))
    return edges.filter(({ from, to, plane }) => {
      const other = known.get(wayFrom(to, from))
      return !other || [from, to].some((spot) => Math.abs(on(plane, spot) - on(other.plane, spot)) > LEVEL)
    })
  })

  /** The points that were added on the edges of a surface, in the order of the edge. */
  const added = [new Map<number, number[]>(), new Map<number, number[]>()] as const
  const spotsOf = (edges: readonly Edge[]) => [...new Set(edges.flatMap(({ from, to }) => [from, to]))]
  const split = (surface: 0 | 1, { from, to }: Edge, numbers: readonly number[]) => {
    const pieces = cutAt(net.points, numbers, from, to)
    added[surface].set(wayFrom(from, to), pieces.slice(1).map((piece) => piece.from))
    return pieces
  }

  const isOnRim = (surface: 0 | 1, { from, to }: Edge) => rims.some((rim) => {
    const loop = surface === 0 ? rim.top : rim.bottom
    return loop.some((a, i) => isOn(net.points[from]!, a, loop[(i + 1) % loop.length]!) && isOn(net.points[to]!, a, loop[(i + 1) % loop.length]!))
  })
  const leaning = open.map((edges, surface) => edges.filter((edge) => isOnRim(surface as 0 | 1, edge)))
  const upright = open.map((edges, surface) => (rims.length === 0 ? edges : edges.filter((edge) => !leaning[surface]!.includes(edge))))

  // Upright faces: on each piece of line, where there is matter on one side only.
  const lines = new Map<number, { a: number; b: number; top: Beside; bottom: Beside }>()
  const numbers = spotsOf(upright.flat())
  for (const surface of [0, 1] as const) {
    for (const edge of upright[surface]!) {
      for (const { from, to } of split(surface, edge, numbers)) {
        const [a, b] = from < to ? [from, to] : [to, from]
        const line = lines.get(wayFrom(a, b)) ?? { a, b, top: {}, bottom: {} }
        lines.set(wayFrom(a, b), line)
        line[surface === 0 ? 'top' : 'bottom'][from < to ? 'left' : 'right'] = edge.plane
      }
    }
  }
  const walls: Array<{ a: number; b: number; low: [number, number]; high: [number, number]; isLeft: boolean }> = []
  const crossings = new Map<number, number[]>()
  for (const [key, { a, b, top: above, bottom: below }] of lines) {
    const limits = [above.left, above.right, below.left, below.right].filter((plane) => plane !== undefined)
    const stops = [...new Set([a, ...crossingsOn(limits, net.points[a]!, net.points[b]!).map((point) => net.id(point)), b])]
    crossings.set(key, stops.slice(1, -1))
    for (const [i, end] of stops.slice(1).entries()) {
      const start = stops[i]!
      const middle = (plane: Plane) => (on(plane, start) + on(plane, end)) / 2
      // Where only one of the surfaces has a step, the other one goes on without ending the volume.
      const isIn = (side: 'left' | 'right', height: number) => {
        const [low, high] = [below[side], above[side]]
        return (low || high) !== undefined && (!low || middle(low) < height) && (!high || height < middle(high))
      }
      const sorted = limits.toSorted((p, q) => middle(p) - middle(q))
      for (const [k, high] of sorted.slice(1).entries()) {
        const low = sorted[k]!
        const between = (middle(low) + middle(high)) / 2
        const [isLeft, isRight] = [isIn('left', between), isIn('right', between)]
        if (isLeft === isRight) continue
        walls.push({
          a: start, b: end, isLeft,
          low: [vertex(start, on(low, start)), vertex(end, on(low, end))], high: [vertex(start, on(high, start)), vertex(end, on(high, end))],
        })
      }
    }
  }

  // Leaning faces: from each side of a rim to the same side of the other one.
  const leaningSpots = leaning.map(spotsOf)
  const pieces = leaning.map((edges, surface) => new Map(edges.flatMap((edge) =>
    split(surface as 0 | 1, edge, leaningSpots[surface]!).map(({ from, to }) => [wayFrom(from, to), edge.plane] as const))))
  const chainOn = (surface: 0 | 1, a: Point, b: Point) => cutAt(net.points, leaningSpots[surface]!, net.id(a), net.id(b)).flatMap(({ from, to }) => {
    const plane = pieces[surface]!.get(wayFrom(from, to))
    return plane ? [vertex(from, on(plane, from)), vertex(to, on(plane, to))] : []
  })
  for (const rim of rims) {
    for (const [i, point] of rim.top.entries()) {
      const k = (i + 1) % rim.top.length
      const around = [...chainOn(1, rim.bottom[i]!, rim.bottom[k]!), ...chainOn(0, point, rim.top[k]!).toReversed()]
      const loop = around.filter((one, j) => one !== around.at(j - 1))
      if (loop.length < 3) continue
      const places = loop.map((one): Spot => [positions[3 * one]!, positions[3 * one + 1]!, positions[3 * one + 2]!])
      triangles.push(...fillSpace(places).map((j) => loop[j]!))
    }
  }

  // Where several upright faces meet, they share all the points of the line between them.
  const corners = new Set(walls.flatMap(({ low, high }) => [...low, ...high]))
  const column = (spot: number, low: number, high: number) => {
    const height = (one: number) => positions[3 * one + 2]!
    return columns.get(spot)!.filter((one) => corners.has(one) && height(one) >= height(low) && height(one) <= height(high)).sort((p, q) => height(p) - height(q))
  }
  for (const { a, b, low, high, isLeft } of walls) {
    const [first, second] = [column(a, low[0], high[0]), column(b, low[1], high[1])]
    for (let [i, k] = [0, 0]; i + k < first.length + second.length - 2;) {
      const isFirst = k === second.length - 1 || (i < first.length - 1 && i / first.length <= k / second.length)
      const triangle = [first[i]!, second[k]!, isFirst ? first[++i]! : second[++k]!]
      triangles.push(...(isLeft ? triangle : triangle.toReversed()))
    }
  }

  for (const [surface, facets] of surfaces.entries()) {
    for (const { plane, rings } of facets) {
      const full = rings.map((ring) => ring.flatMap((from, i) => [from, ...pointsOn(surface as 0 | 1, from, ring[(i + 1) % ring.length]!)]))
      const spots = full.flat()
      const isAsGiven = full.every((ring, i) => ring.length === rings[i]!.length)
      const cut = isAsGiven ? filled(plane.polygon) : fill(full.map((ring) => ring.map((spot) => net.points[spot]!)))
      const own = cut.map((i) => vertex(spots[i]!, on(plane, spots[i]!)))
      triangles.push(...(surface === 0 ? own : own.toReversed()))
    }
  }
  const indices = new Uint32Array(apart(positions, triangles))
  return { positions: new Float32Array(positions), indices }

  function pointsOn(surface: 0 | 1, from: number, to: number): number[] {
    const stops = [from, ...(added[surface].get(wayFrom(from, to)) ?? []), to]
    return stops.slice(1).flatMap((end, i) => {
      const start = stops[i]!
      const across = crossings.get(start < end ? wayFrom(start, end) : wayFrom(end, start)) ?? []
      return [...(start < end ? across : across.toReversed()), ...(i < stops.length - 2 ? [end] : [])]
    })
  }
}

/** A surface is the bottom of one layer and the top of the next one: it is cut into triangles once. */
const cuts = new WeakMap<Polygon, number[]>()
function filled(polygon: Polygon): number[] {
  const known = cuts.get(polygon) ?? fill([polygon.outer, ...polygon.holes])
  cuts.set(polygon, known)
  return known
}

/** Whether every edge belongs to two triangles, that run along it in opposite directions. */
export function isClosed({ indices }: Volume): boolean {
  const edges = new Set<number>()
  const end = (i: number) => indices[i % 3 === 2 ? i - 2 : i + 1]!
  for (let i = 0; i < indices.length; i++) edges.add(wayFrom(indices[i]!, end(i)))
  return edges.size === indices.length && indices.every((from, i) => edges.has(wayFrom(end(i), from)))
}

/** Whether a point is on a line between two others, ends included. */
function isOn(point: Point, a: Point, b: Point): boolean {
  const along = unit(a, b)
  const gap = minus(point, a)
  const place = dot(gap, along)
  return place > -SAME && place < Math.hypot(b[0] - a[0], b[1] - a[1]) + SAME && Math.abs(gap[0] * along[1] - gap[1] * along[0]) < 2 * SAME
}

/** Where planes pass through each other between two points, from the first to the second. */
function crossingsOn(planes: readonly Plane[], a: Point, b: Point): Point[] {
  const parts = planes.flatMap((p, i) => planes.slice(i + 1).flatMap((q) => {
    const [start, end] = [heightOn(p, a) - heightOn(q, a), heightOn(p, b) - heightOn(q, b)]
    return Math.min(Math.abs(start), Math.abs(end)) > LEVEL && start * end < 0 ? [start / (start - end)] : []
  }))
  return parts.sort((p, q) => p - q).map((t): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
}
