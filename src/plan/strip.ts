import type { Point } from '../core/types'
import { arcSteps, type Segment } from '../core/path'

/** A place along a strip. The point at offset o is `at + o × normal`; the normal points to the left. */
interface Station {
  at: Point
  normal: Point
  distance: number
}

/** The part of a wall that follows one segment of its path. */
export interface Strip {
  stations: Station[]
  straight: boolean
  length: number
  /** Offsets beyond these would pass the centre of the arc. */
  limits: readonly [low: number, high: number]
}

/** One end of a strip, seen from that end towards the strip. */
export interface End {
  at: Point
  /** Towards the strip. */
  direction: Point
  /** To the left of `direction`. */
  normal: Point
  /** The layer boundaries from left to right of `direction`. */
  offsets: readonly number[]
  straight: boolean
  /** The line of a layer boundary, starting at this end. */
  lineAt(offset: number): Point[]
}

export function stripOf({ from, to, length, arc }: Segment, widest: number): Strip {
  if (!arc) {
    const normal: Point = [(from[1] - to[1]) / length, (to[0] - from[0]) / length]
    return {
      stations: [
        { at: from, normal, distance: 0 },
        { at: to, normal, distance: length },
      ],
      straight: true,
      length,
      limits: [-Infinity, Infinity],
    }
  }
  const { centre, radius, start, sweep } = arc
  const turn = Math.sign(sweep)
  const steps = arcSteps(sweep, radius + widest)
  const step = Math.abs(sweep) / steps
  // The inner points stand off the arc by a hair, so that the short segments enclose exactly the area of the arc.
  const inner = steps - 2
  const total = (steps * step) / Math.sin(step)
  const swell = inner === 0 ? total / 2 : (Math.sqrt(1 + inner * total) - 1) / inner
  const stations = Array.from({ length: steps + 1 }, (_, k): Station => {
    const angle = start + (sweep * k) / steps
    const scale = k === 0 || k === steps ? 1 : swell
    const x = Math.cos(angle) * scale
    const y = Math.sin(angle) * scale
    return {
      at: k === 0 ? from : k === steps ? to : [centre[0] + radius * x, centre[1] + radius * y],
      normal: [-turn * x, -turn * y],
      distance: (length * k) / steps,
    }
  })
  return { stations, straight: false, length, limits: turn > 0 ? [-Infinity, radius] : [-radius, Infinity] }
}

function offsetPoint({ at, normal }: Pick<Station, 'at' | 'normal'>, offset: number): Point {
  return [at[0] + normal[0] * offset, at[1] + normal[1] * offset]
}

function clamp(strip: Strip, offset: number): number {
  return Math.min(strip.limits[1], Math.max(strip.limits[0], offset))
}

export function lineAt(strip: Strip, offset: number): Point[] {
  const held = clamp(strip, offset)
  return strip.stations.map((station) => offsetPoint(station, held))
}

/** The point at a distance along the strip and at an offset from its path. */
export function pointIn(strip: Strip, distance: number, offset: number): Point {
  const { stations } = strip
  let k = 1
  while (k < stations.length - 1 && stations[k]!.distance < distance) k++
  const a = stations[k - 1]!
  const b = stations[k]!
  const t = (distance - a.distance) / (b.distance - a.distance)
  const held = clamp(strip, offset)
  const p = offsetPoint(a, held)
  const q = offsetPoint(b, held)
  return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
}

/** The strip between two offsets, made longer at each end by the given lengths. */
export function ringOf(strip: Strip, left: number, right: number, before: number, after: number): Point[] {
  const longer = (line: Point[]) => {
    const { normal: first } = strip.stations[0]!
    const { normal: last } = strip.stations.at(-1)!
    const start = line[0]!
    const end = line.at(-1)!
    const head: Point = [start[0] - first[1] * before, start[1] + first[0] * before]
    const tail: Point = [end[0] + last[1] * after, end[1] - last[0] * after]
    if (strip.straight) return [head, tail]
    return [...(before > 0 ? [head] : []), ...line, ...(after > 0 ? [tail] : [])]
  }
  return [...longer(lineAt(strip, right)), ...longer(lineAt(strip, left)).reverse()]
}

export function endOf(strip: Strip, offsets: readonly number[], side: 'start' | 'end'): End {
  const { at, normal } = strip.stations.at(side === 'start' ? 0 : -1)!
  const direction: Point = [normal[1], -normal[0]]
  const { straight } = strip
  if (side === 'start') {
    return { at, direction, normal, offsets, straight, lineAt: (offset) => lineAt(strip, offset) }
  }
  return {
    at,
    direction: [-direction[0], -direction[1]],
    normal: [-normal[0], -normal[1]],
    offsets: offsets.map((offset) => -offset).reverse(),
    straight,
    lineAt: (offset) => lineAt(strip, -offset).reverse(),
  }
}
