import { region } from '../draw/region'
import type { Spot } from '../draw/types'
import { random } from '../library/random'
import { area, contains, signedArea, type Polygon } from '../plan/polygon'
import { drift, seedOf } from './chance'
import { stretches } from './clip'
import { PAPER, TOOLS, type Colour, type Tone, type Weight } from './tools'
import type { Hand, Trace } from './types'

/** The movements of the hand, in millimetres on an A3 sheet, from the careful hand to the quick one. */
const SWAY = { careful: 0.07, quick: 0.42, wave: 30 }
const TREMBLE = { careful: 0.02, quick: 0.05, wave: 4.5 }
const OVERSHOOT = { careful: 0.5, quick: 3.2, most: 0.14 }
const MISS = { careful: 0.05, quick: 0.3 }
/** How far a stroke bends, compared with its length. */
const BEND = { careful: 0.0006, quick: 0.0035 }
/** Between two places where the hand is calculated. */
const STEP = 3
/** Over this length, the pressure changes. */
const PRESS = 17
/** A surface narrower than this is left to the lines, in millimetres. */
const NARROW = 0.9
/** What is left of a surface between two others is not a surface when it is thinner than this, in millimetres. */
const SLIVER = 0.25
/** Places this close to the edge of a surface are on it, in millimetres. */
const TOUCHING = 0.001
/** A pencil covers a surface with strokes close to each other, over a lighter tone. Small marks are only filled. */
const FULL = { from: 8, under: 0.72, angle: 52, step: 0.55, opacity: 0.42 }
/** A long line is drawn again, beside itself. */
const AGAIN = { from: 12, aside: 0.35 }

export interface LineLook {
  colour?: Colour
  /** The line goes past its ends, as when a corner is drawn. */
  isLoose?: boolean
  /** Drawn a second time. */
  isDouble?: boolean
  /** A factor on the width. */
  wide?: number
  /** Lengths of line and of paper. */
  dashes?: readonly number[]
}

export interface ToneLook {
  /** Of the strokes, in degrees. */
  angle: number
  colour?: Colour
  /** Parts that stay white. */
  without?: readonly Spot[][]
  /** Parts without strokes, where something is written. */
  gaps?: readonly Spot[][]
  /** A factor on the strength. */
  strength?: number
  /** How much lighter it gets towards the ground, from 0 to 1. */
  fade?: number
}

/** The sheet under the hand. Every stroke depends only on what it draws, so that a change of the building is redrawn only there. */
export interface Pad {
  hand: Hand
  traces: Trace[]
  /** What is drawn next is placed from here: the same building elsewhere on the sheet gets the same strokes. */
  from(origin: Spot): void
  line(a: Spot, b: Spot, weight: Weight, look?: LineLook): void
  /** A line through several places. Rounded when `isCurved`. */
  path(points: readonly Spot[], weight: Weight, look?: LineLook & { isCurved?: boolean; isClosed?: boolean }): void
  /** A wash and the strokes over it. */
  tone(rings: readonly Spot[][], tone: Tone, look: ToneLook): void
  /** One flat tone without strokes. */
  wash(rings: readonly Spot[][], tone: Tone, look?: { strength?: number }): void
  /** Takes away what is drawn under a surface. */
  paper(rings: readonly Spot[][]): void
  /** One movement of the pen that writes, for letters of this height. */
  pen(points: readonly Spot[], size: number, colour: Colour, wide: number): void
  /** What the Pencil wrote, as it was written: places and pressures between 0 and 1. */
  written(points: readonly (readonly [x: number, y: number, pressure: number])[]): void
  /** A surface entirely covered, such as what is cut. */
  fill(rings: readonly Spot[][], colour?: Colour): void
}

export function createPad(hand: Hand): Pad {
  const { tool: name, looseness, seed } = hand
  const tool = TOOLS[name]
  const traces: Trace[] = []
  let origin: Spot = [0, 0]
  const between = ({ careful, quick }: { careful: number; quick: number }) => careful + (quick - careful) * looseness
  /** Moved a little, so that round figures do not fall between two numbers. */
  const keyOf = (points: readonly Spot[]) => points.map(([x, y]) => `${Math.round((x - origin[0]) * 5 + 0.137)} ${Math.round((y - origin[1]) * 5 + 0.137)}`).join()
  const chance = (what: string, points: readonly Spot[]) => random(seedOf(seed, what, keyOf(points)))

  /** One movement of the hand along places that are already where it goes. */
  function stroke(points: readonly Spot[], width: number, next: () => number, colour: Colour, look: { opacity?: number; dashes?: readonly number[] | undefined; isSmall?: boolean } = {}) {
    const { length, at } = measured(points)
    if (length < 0.05) return
    const small = look.isSmall ? 0.35 : 1
    const [sway, tremble, press] = [drift(next, length, SWAY.wave), drift(next, length, TREMBLE.wave), drift(next, length, PRESS)]
    const [swayBy, trembleBy] = [between(SWAY) * small, between(TREMBLE) * small]
    const places = spread(points, Math.max(2, Math.ceil(length / STEP))).map((s) => {
      const { spot, direction: [dx, dy] } = at(s)
      return { spot: aside(spot, [-dy, dx], sway(s) * swayBy * Math.min(1, length / 20) + tremble(s) * trembleBy), out: [-dy, dx] as Spot, s }
    })
    const paint = tool.colours[colour]
    const opacity = (look.opacity ?? 1) * tool.opacity
    if (look.dashes) {
      traces.push({ kind: 'line', colour: paint, opacity, width, points: places.map(({ spot }) => rounded(spot)), grain: look.dashes, end: 'round' })
      return
    }
    const [head, tail] = [Math.min(1.2, length * 0.25), Math.min(7, length * 0.35)]
    const half = places.map(({ s }) => {
      const pressed = 1 + press(s) * 0.5 * tool.pressure + (0.5 - s / length) * 0.35 * tool.pressure
      const ends = Math.min(1, 0.5 + (0.5 * s) / head, tool.tail + ((1 - tool.tail) * (length - s)) / tail)
      return (width * pressed * ends) / 2
    })
    const side = (sign: 1 | -1) => places.map(({ spot, out }, i) => rounded(aside(spot, out, half[i]! * sign)))
    traces.push({ kind: 'fill', colour: paint, opacity, rings: [[...side(1), ...side(-1).reverse()]], isRound: true })
    if (!tool.grain || look.opacity !== undefined) return
    for (const sign of [1, -1] as const) {
      traces.push({
        kind: 'line', colour: paint, opacity: opacity * 0.6, width: Math.round(width * 32) / 100, end: 'round', grain: grainFrom(tool.grain, next),
        points: places.map(({ spot, out }, i) => rounded(aside(spot, out, half[i]! * sign * 1.05))),
      })
    }
  }

  function straight(a: Spot, b: Spot, width: number, next: () => number, look: LineLook) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length < 0.05) return
    const [dx, dy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
    const past = () => (look.isLoose === false ? 0 : Math.min(length * OVERSHOOT.most, between(OVERSHOOT) * (0.35 + 0.65 * next())))
    const miss = () => (next() - 0.5) * 2 * Math.min(between(MISS), length * 0.05)
    const place = (along: number, aside: number): Spot => [a[0] + dx * along - dy * aside, a[1] + dy * along + dx * aside]
    const [start, end, from, to] = [-past(), length + past(), miss(), miss()]
    const bend = (next() * 2 - 1) * between(BEND) * length
    const count = Math.max(2, Math.ceil(length / 12))
    const points = Array.from({ length: count + 1 }, (_, i) => {
      const t = i / count
      return place(start + (end - start) * t, from + (to - from) * t + bend * 4 * t * (1 - t))
    })
    // The hand goes either way.
    stroke(next() < 0.5 ? points : points.reverse(), width, next, look.colour ?? 'line', { dashes: look.dashes })
  }

  function wash(rings: readonly Spot[][], tone: Tone, strength: number) {
    const { colour, opacity } = tool.washes[tone]
    // Two layers that do not quite cover each other, as when the brush comes back.
    for (const layer of [0, 1]) {
      const moved = rings.map((ring) => wavering(ring, chance(`${tone}wash${layer}`, ring.slice(0, 3)), 0.15 + 0.55 * looseness))
      if (moved.length > 0) traces.push({ kind: 'fill', colour, opacity: hundredth(opacity * strength * 0.55), rings: moved })
    }
  }

  return {
    hand,
    traces,
    from(place) { origin = place },
    line(a, b, weight, look = {}) {
      const next = chance(weight, [a, b])
      const width = tool.widths[weight] * (look.wide ?? 1)
      straight(a, b, width, next, look)
      const length = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (!look.isDouble || length < AGAIN.from) return
      const shift = between({ careful: 0.12, quick: AGAIN.aside }) * (next() < 0.5 ? -1 : 1)
      const [ox, oy] = [(-(b[1] - a[1]) / length) * shift, ((b[0] - a[0]) / length) * shift]
      const [s, e] = [next() * 0.12 * looseness, 1 - next() * 0.2 * looseness]
      const at = (t: number): Spot => [a[0] + (b[0] - a[0]) * t + ox, a[1] + (b[1] - a[1]) * t + oy]
      straight(at(s), at(e), width * 0.6, next, look)
    },
    path(points, weight, { isCurved, isClosed, colour = 'line', wide = 1, dashes } = {}) {
      const next = chance(weight, points.length > 8 ? [points[0]!, points[Math.floor(points.length / 2)]!, points.at(-1)!] : points)
      const ring = isClosed ? [...points, points[0]!] : [...points]
      const way = isCurved ? curved(ring, isClosed ?? false) : ring
      // A closed line goes a little past the place where it began.
      const end = isClosed && way.length > 2 ? [...way, mixed(way[0]!, way[1]!, 0.6)] : way
      stroke(end, tool.widths[weight] * wide, next, colour, { dashes, isSmall: measured(end).length < 25 })
    },
    tone(rings, tone, { angle, colour = tone === 'idea' ? 'idea' : 'line', without = [], gaps = [], strength = 1, fade = 0 }) {
      const { step, width, opacity, turns, reach } = tool.strokes[tone]
      const box = boxOf(rings)
      if (Math.min(box.maxX - box.minX, box.maxY - box.minY) < NARROW) return
      wash(without.length > 0 ? rest(rings, without) : rings, tone, strength)
      const paint = tool.isMarker ? tool.washes[tone].colour : tool.colours[colour]
      turns.forEach((turn, pass) => {
        for (const [a, b] of stretches(rings, [without, ...gaps.map((gap) => [gap])], { angle: angle + turn, step, origin })) {
          const next = chance(`${tone}${pass}`, [a, b])
          const length = Math.hypot(b[0] - a[0], b[1] - a[1])
          const [dx, dy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
          const shift = (next() - 0.5) * step * (0.25 + 0.5 * looseness)
          const at = (along: number): Spot => [a[0] + dx * along - dy * shift, a[1] + dy * along + dx * shift]
          const slip = () => (next() - 0.5) * 2 * Math.min(length * 0.1, 0.1 + 0.55 * looseness)
          for (let from = slip(), isLast = false; !isLast;) {
            // The longest of the strokes below still ends on the surface.
            isLast = length - from < reach * 1.5
            const to = isLast ? length + slip() : from + reach * (0.5 + next())
            const middle = at((from + to) / 2)
            // Light comes back from the ground, so that shade is lighter below.
            const own = strength * (1 - (fade * (box.maxY - middle[1])) / (box.maxY - box.minY || 1))
            if (tool.isMarker || tool.grain) {
              const bend = (next() - 0.5) * 0.03 * looseness * Math.min(40, to - from)
              traces.push({
                kind: 'line', colour: paint, opacity: hundredth(opacity * own * (0.65 + 0.7 * next())), width: hundredth(width * (0.7 + 0.6 * next())), end: 'flat',
                points: [at(from), aside(middle, [-dy, dx], bend), at(to)].map(rounded),
              })
            } else if (next() < own + 0.05) {
              const ends: Spot[] = [at(from), at(to)]
              stroke(next() < 0.5 ? ends : ends.reverse(), width * (0.75 + 0.5 * next()), next, colour, { opacity, isSmall: true })
            }
            from = to + (0.1 + 0.6 * next()) * (tool.grain ? 0.3 : 1)
          }
        }
      })
    },
    wash(rings, tone, { strength = 1 } = {}) { wash(rings, tone, strength) },
    paper(rings) { traces.push({ kind: 'fill', colour: PAPER, opacity: 1, rings: rings.map((ring) => ring.map(rounded)) }) },
    pen(points, size, colour, wide) {
      traces.push({
        kind: 'line', colour: tool.colours[colour], opacity: tool.opacity, width: hundredth(size * tool.letters * wide), end: 'round',
        points: sharpened(points, size * 0.06).map(rounded),
      })
    },
    written(points) {
      const [colour, width] = [tool.colours.idea, tool.widths.edge * 1.5]
      const places = points.map(([x, y]): Spot => [x, y])
      if (points.length < 3) {
        traces.push({ kind: 'line', colour, opacity: tool.opacity, width, end: 'round', points: [places[0]!, places[1] ?? aside(places[0]!, [1, 0], 0.01)] })
        return
      }
      const side = (sign: 1 | -1) => places.map((place, i): Spot => {
        const [[ax, ay], [bx, by]] = [places[Math.max(0, i - 1)]!, places[Math.min(places.length - 1, i + 1)]!]
        const length = Math.hypot(bx - ax, by - ay) || 1
        return rounded(aside(place, [-(by - ay) / length, (bx - ax) / length], sign * width * (0.25 + 0.5 * points[i]![2])))
      })
      traces.push({ kind: 'fill', colour, opacity: tool.opacity, isRound: true, rings: [[...side(1), ...side(-1).reverse()]] })
    },
    fill(rings, colour = 'line') {
      const moved = rings.map((ring) => wavering(ring, chance('fill', ring.slice(0, 3)), 0.05 + 0.13 * looseness))
      const { minX, minY, maxX, maxY } = boxOf(rings)
      const isLarge = Math.min(maxX - minX, maxY - minY) > FULL.from
      traces.push({ kind: 'fill', colour: tool.colours[colour], opacity: tool.opacity * (tool.grain && isLarge ? FULL.under : 1), rings: moved })
      if (!tool.grain || !isLarge) return
      for (const [a, b] of stretches(rings, [], { angle: FULL.angle, step: FULL.step, origin })) {
        const next = chance('full', [a, b])
        traces.push({
          kind: 'line', colour: tool.colours[colour], opacity: hundredth(FULL.opacity * (0.5 + next())), width: hundredth(FULL.step * (0.9 + 0.5 * next())), end: 'flat', points: [rounded(a), rounded(b)],
        })
      }
    },
  }
}

const hundredth = (value: number) => Math.round(value * 100) / 100
const aside = ([x, y]: Spot, [ox, oy]: Spot, by: number): Spot => [x + ox * by, y + oy * by]
/** The same grain, begun somewhere else. */
const grainFrom = (grain: readonly number[], next: () => number) => {
  const start = Math.floor((next() * grain.length) / 2) * 2
  return [...grain.slice(start), ...grain.slice(0, start)]
}

/** Surfaces filled even-odd, less others. */
function rest(rings: readonly Spot[][], without: readonly Spot[][]): Spot[][] {
  return region(nested(rings), nested(without))
    .filter((polygon) => area(polygon) > SLIVER * lengthOf(polygon.outer))
    .flatMap(({ outer, holes }) => [outer, ...holes])
}

const lengthOf = (ring: readonly Spot[]) => measured([...ring, ring[0]!]).length / 2

/** Polygons from rings in any direction. */
function nested(rings: readonly Spot[][]): Polygon[] {
  const sorted = [...rings].filter((ring) => ring.length > 2).sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))
  const polygons: Polygon[] = []
  for (const ring of sorted) {
    const around = polygons.find(({ outer, holes }) => isAround(outer, ring) && !holes.some((hole) => isAround(hole, ring)))
    if (around) around.holes.push(ring)
    else polygons.push({ outer: ring, holes: [] })
  }
  return polygons
}

/** Rings may touch, never cross: one point well inside is enough. */
const isAround = (outer: Spot[], ring: readonly Spot[]) => ring.some((spot) => contains({ outer, holes: [] }, spot, -TOUCHING))

function boxOf(rings: readonly Spot[][]) {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const ring of rings) {
    for (const [x, y] of ring) {
      box.minX = Math.min(box.minX, x)
      box.minY = Math.min(box.minY, y)
      box.maxX = Math.max(box.maxX, x)
      box.maxY = Math.max(box.maxY, y)
    }
  }
  return box
}

const rounded = ([x, y]: Spot): Spot => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]
const mixed = (a: Spot, b: Spot, t: number): Spot => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

/** The length of a line, and the place and direction at a distance along it. */
export function measured(points: readonly Spot[]): { length: number; at(distance: number): { spot: Spot; direction: Spot } } {
  const ends = [0]
  for (let i = 1; i < points.length; i++) ends.push(ends[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]))
  const length = ends.at(-1)!
  return {
    length,
    at(distance) {
      let i = 1
      while (i < ends.length - 1 && ends[i]! < distance) i++
      const [a, b] = [points[i - 1]!, points[i]!]
      const own = ends[i]! - ends[i - 1]! || 1
      return { spot: mixed(a, b, (distance - ends[i - 1]!) / own), direction: [(b[0] - a[0]) / own, (b[1] - a[1]) / own] }
    },
  }
}

/** A corner stays sharp when the places around it are this close, in millimetres. */
const SHARP = 0.22
const isCorner = (a: Spot, b: Spot, c: Spot) => {
  const [p, q] = [[b[0] - a[0], b[1] - a[1]], [c[0] - b[0], c[1] - b[1]]] as const
  return p[0] * q[0] + p[1] * q[1] < 0.94 * Math.hypot(...p) * Math.hypot(...q)
}

/** The same line with two more places beside each corner, so that the curve that they lead keeps it. */
function sharpened(points: readonly Spot[], by: number): Spot[] {
  return points.flatMap((point, i): Spot[] => {
    const [before, after] = [points[i - 1], points[i + 1]]
    if (!before || !after || !isCorner(before, point, after)) return [point]
    const near = (to: Spot) => mixed(point, to, Math.min(0.5, by / Math.hypot(to[0] - point[0], to[1] - point[1])))
    return [near(before), point, near(after)]
  })
}

/** Distances along a line: its corners, and regular places between them. */
function spread(points: readonly Spot[], count: number): number[] {
  const { length } = measured(points)
  const regular = Array.from({ length: count + 1 }, (_, i) => (length * i) / count)
  if (points.length === 2) return regular
  let at = 0
  const corners = points.slice(1, -1).flatMap((point, i) => {
    at += Math.hypot(point[0] - points[i]![0], point[1] - points[i]![1])
    return isCorner(points[i]!, point, points[i + 2]!) ? [at - SHARP, at, at + SHARP] : [at]
  }).filter((s) => s > 0 && s < length)
  const near = length / count / 3
  return [...corners, ...regular.filter((s) => s === 0 || s === length || corners.every((corner) => Math.abs(corner - s) > near))].sort((a, b) => a - b)
}

/** A rounded line through places. */
export function curved(points: readonly Spot[], isClosed = false, steps = 6): Spot[] {
  const at = (i: number): Spot => {
    if (points[i]) return points[i]
    if (isClosed) return i < 0 ? points.at(i - 1)! : points[i - points.length + 1]!
    return i < 0 ? points[0]! : points.at(-1)!
  }
  return points.slice(1).flatMap((to, k): Spot[] => {
    const [a, b, d] = [at(k - 1), points[k]!, at(k + 2)]
    return Array.from({ length: k === 0 ? steps + 1 : steps }, (_, i): Spot => {
      const t = (k === 0 ? i : i + 1) / steps
      const mix = (p: number, q: number, r: number, s: number) =>
        0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t)
      return [mix(a[0], b[0], to[0], d[0]), mix(a[1], b[1], to[1], d[1])]
    })
  })
}

/** An outline whose sides are not quite straight and not quite at their place. */
function wavering(ring: readonly Spot[], next: () => number, by: number): Spot[] {
  const closed = [...ring, ring[0]!]
  const { length, at } = measured(closed)
  const [x, y] = [drift(next, length, 9), drift(next, length, 9)]
  const places = spread(closed, Math.max(4, Math.ceil(length / 7)))
  return places.slice(0, -1).map((s) => {
    const { spot } = at(s)
    // Both ends meet.
    const ease = Math.min(1, s / 6, (length - s) / 6)
    return rounded([spot[0] + x(s) * by * ease, spot[1] + y(s) * by * ease])
  })
}
