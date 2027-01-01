import type { Point } from '../core/types'
import { cancel, createNet, cross, cutAt, dot, leftOf, minus, moved, SAME, trace, type Net, type Piece } from './net'

/**
 * The roof seen as the edge of what is still above a height, while that height rises. Each side moves inwards at the pace of its
 * slope, a gable stands still, and every line of the roof is the track of a corner. This is a straight skeleton in which each side
 * has its own pace and may change it on the way, which planes cut against each other cannot give for an outline with inner corners.
 */

/** From a height on, how far a side is from where it started, and how far it goes inwards for each metre of height. */
export interface Run {
  from: number
  offset: number
  speed: number
  /** Names the plane that it draws. A side that draws none only ends what is beside it. */
  face?: number
}

/** Sides on the same line with the same runs must be the same side. */
export interface Side {
  at: Point
  /** Length 1, with the roof on the left. */
  along: Point
  /** From the lowest to the highest. Below the first one, and always when there is none, the side stands still. */
  runs: readonly Run[]
  /** Names the straight front on which it was drawn. None for an upright step. */
  front: number | null
  /** How long it was drawn, from its first point to its last: where two sides come to one line, the longer one goes on. */
  span: number
}

/** Where a side starts. */
export interface Corner {
  point: number
  side: number
}

export interface Risen {
  /** What surrounds each plane, in no order. */
  faces: Map<number, Piece[]>
  /** What is left at the last height, or what no slope has covered. */
  rest: Corner[][]
  /** Those that were given, then the upright steps that were added between two sides on one line. */
  sides: Side[]
}

/** A corner on its way, last seen at a height. */
interface Tip {
  born: number
  at: Point
  height: number
  speed: Point
}

/** What a part of a side does. `isHeld`: it never starts. */
interface State {
  side: number
  run: number
  isHeld: boolean
}

/** The part of a side between two corners. */
interface Edge extends State {
  start: Tip
  end: Tip
}

/** A piece of what was an edge until the present height. */
interface Part extends Piece {
  was: Edge
}

/** An edge to come. It has no parts as long as it has no length. */
interface Stretch extends State, Piece {
  parts: Part[]
}

/** Two directions whose sine is smaller are the same. */
const PARALLEL = 1e-7
/** Heights closer than this are the same. */
const LEVEL = 1e-9
/** More stops than any outline needs, for each of its corners. */
const STOPS = 20

const isSameWay = (a: Point, b: Point) => Math.abs(cross(a, b)) < PARALLEL && dot(a, b) > 0
const isSame = (a: State, b: State) => a.side === b.side && a.run === b.run && a.isHeld === b.isHeld
const after = <T>(list: readonly T[], i: number) => list[(i + 1) % list.length]!
/** The length of a side between its two neighbours, for each metre by which it is inwards of the point where they meet. 0 when it turns between them one way and then the other. */
const widening = (before: Point, own: Point, next: Point) => {
  const [first, second] = [cross(before, own), cross(own, next)]
  return first * second > PARALLEL ** 2 ? dot(before, own) / first + dot(own, next) / second : 0
}
/** Whether a corner was between them before. */
const wereNeighbours = (a: Stretch, b: Stretch) => a.parts.length > 0 && a.parts.at(-1)!.was.end === b.parts[0]?.was.start

/** Raises the edge of a roof until nothing is left, or until a height. */
export function rise(net: Net, outline: ReadonlyArray<readonly Corner[]>, given: readonly Side[], until = Infinity): Risen {
  const sides = [...given]
  const order = outline.map((corners) => corners.map(({ side }) => side))
  const faces = new Map<number, Piece[]>()
  let height = Math.min(until, ...outline.flat().flatMap(({ side }) => sides[side]!.runs[0]?.from ?? []))
  let loops = outline.map((corners) => {
    const tips = corners.map(({ point }): Tip => ({ born: point, at: net.points[point]!, height, speed: [0, 0] }))
    return corners.map(({ side }, i): Edge => ({ side, run: -1, isHeld: false, start: tips[i]!, end: after(tips, i) }))
  })

  const alongOf = ({ side }: State) => sides[side]!.along
  const isFlush = (a: State, b: State) => isSameWay(alongOf(a), alongOf(b))
  const isOneFront = (a: State, b: State) => sides[a.side]!.front !== null && sides[a.side]!.front === sides[b.side]!.front
  const runsOf = ({ side }: State) => sides[side]!.runs
  const runOf = (state: State) => runsOf(state)[state.run]
  const nextRunOf = (state: State) => (state.isHeld ? undefined : runsOf(state)[state.run + 1])
  const speedOf = (state: State) => runOf(state)?.speed ?? 0
  const offsetAt = (run: Run | undefined) => (run ? run.offset + run.speed * (height - run.from) : 0)
  const isEnd = (state: State) => runOf(state) !== undefined && runOf(state)!.face === undefined
  const spanOf = (state: State) => (state.isHeld || runsOf(state).length === 0 ? -1 : sides[state.side]!.span)
  const placeOf = (tip: Tip, at = height) => moved(tip.at, tip.speed, at - tip.height)

  const surround = (state: State, from: number, to: number) => {
    const face = runOf(state)?.face
    if (face === undefined || from === to) return
    const pieces = faces.get(face)
    if (pieces) pieces.push({ from, to })
    else faces.set(face, [{ from, to }])
  }
  const finish = (tip: Tip, before: Edge, next: Edge, now: number) => {
    surround(before, tip.born, now)
    surround(next, now, tip.born)
  }

  /** From a point to where two sides meet, when their lines pass `a` and `b` metres inwards of it. */
  const meeting = (one: State, other: State, a: number, b: number): Point => {
    const [u, v] = [alongOf(one), alongOf(other)]
    const sine = cross(u, v)
    return Math.abs(sine) < PARALLEL ? moved([0, 0], leftOf(u), a) : [(a * v[0] - b * u[0]) / sine, (a * v[1] - b * u[1]) / sine]
  }
  const tipAt = (point: Point, a: State, b: State): Tip => {
    const gap = (state: State) => offsetAt(runOf(state)) - dot(minus(point, sides[state.side]!.at), leftOf(alongOf(state)))
    const exact = meeting(a, b, gap(a), gap(b))
    return {
      born: net.id(point), height, speed: meeting(a, b, speedOf(a), speedOf(b)),
      at: Math.hypot(...exact) < 10 * SAME ? moved(point, exact) : point,
    }
  }

  const started = ({ side, run, isHeld }: State): State => {
    const state = { side, run, isHeld }
    for (let next = nextRunOf(state); next && next.from <= height + LEVEL; next = nextRunOf(state)) state.run++
    return state
  }

  /**
   * Two planes that come to one line go on as the longer side, or as the steeper one when they are as long, so that no wall appears in
   * the middle of a roof. What was drawn decides, and not the height.
   */
  const taken = (stretches: Stretch[]): Stretch[] => {
    const i = stretches.findIndex((a, i) => {
      const b = after(stretches, i)
      return isFlush(a, b) && speedOf(a) !== speedOf(b) && !isEnd(a) && !isEnd(b) && !isOneFront(a, b)
    })
    if (i < 0) return stretches
    const j = (i + 1) % stretches.length
    const [a, b] = [stretches[i]!, stretches[j]!]
    const gap = spanOf(a) - spanOf(b)
    const [winner, loser] = (Math.abs(gap) > SAME ? gap > 0 : speedOf(a) < speedOf(b)) ? [i, j] : [j, i]
    const { side, run, isHeld } = stretches[winner]!
    return taken(joined(stretches.with(loser, { ...stretches[loser]!, side, run, isHeld })))
  }

  /** Other sides on one line that do not go at the same pace are kept apart by an upright step, and those of one front when they ever will. */
  const stepped = (here: Net, stretches: Stretch[]): Stretch[] => stretches.flatMap((a, i) => {
    const b = after(stretches, i)
    const isApart = speedOf(a) !== speedOf(b) || (isOneFront(a, b) && runsOf(a).at(-1)?.from !== runsOf(b).at(-1)?.from)
    if (!isApart || !(isFlush(a, b) || isOneFront(a, b))) return [a]
    const inwards = leftOf(alongOf(a))
    const along: Point = speedOf(a) > speedOf(b) ? [-inwards[0], -inwards[1]] : inwards
    const side = sides.push({ at: here.points[a.to]!, along, runs: [], front: null, span: 0 }) - 1
    return [a, { side, run: -1, isHeld: true, from: a.to, to: a.to, parts: [] }]
  })

  /**
   * Sides that had disappeared before they did all that they do. They come back at the corner of their neighbours when it has passed them:
   * a half hip over a ridge, or the eaves of a short side whose plane does not reach them.
   */
  const waiting = new Set<number>()
  const entering = (before: State, next: State): number[] => [...waiting].filter((own) => order.some((ring) => {
    const place = ring.indexOf(own)
    const seen = (step: number) => {
      for (let i = 1; i < ring.length; i++) {
        const side = ring.at((place + step * i) % ring.length)!
        if (!waiting.has(side)) return side
      }
      return undefined
    }
    return place >= 0 && seen(-1) === before.side && seen(1) === next.side
  }))
  /** How long a side is between two others that meet at a tip, and how fast it gets longer. It is negative as long as it is not there. */
  const lengthOf = (own: number, run: Run, before: State, next: State, tip: Tip) => {
    const { at, along } = sides[own]!
    const inwards = leftOf(along)
    const widens = widening(alongOf(before), along, alongOf(next))
    return { length: widens * (offsetAt(run) - dot(minus(placeOf(tip), at), inwards)), growth: widens * (run.speed - dot(tip.speed, inwards)) }
  }
  const back = (here: Net, stretches: Stretch[]): Stretch[] => (waiting.size === 0 ? stretches : stretches.flatMap((a, i) => {
    const b = after(stretches, i)
    const own = entering(a, b).find((side) => {
      const run = runOf(started({ side, run: -1, isHeld: false }))
      if (!run) return false
      const { length, growth } = lengthOf(side, run, a, b, tipAt(here.points[a.to]!, a, b))
      return growth > 0 && length > -SAME
    })
    if (own === undefined) return [a]
    waiting.delete(own)
    return [a, { ...started({ side: own, run: -1, isHeld: false }), from: a.to, to: a.to, parts: [] }]
  }))

  /** Brings the sides to the present height: joins those that met, and starts those whose slope begins or changes here. */
  const settle = () => {
    const here = createNet()
    const spots = new Map(loops.flat().map(({ start }) => [start, here.id(placeOf(start))]))
    const numbers = [...new Set(spots.values())]
    const parts = loops.flat().flatMap((was) =>
      cutAt(here.points, numbers, spots.get(was.start)!, spots.get(was.end)!).map((piece): Part => ({ ...piece, was })))
    const point = (spot: number) => net.id(here.points[spot]!)
    const { kept, met } = cancel(parts)
    for (const { was, from, to } of met) surround(was, point(to), point(from))

    const staying = new Set<Tip>()
    const settled = trace(here.points, kept).map((loop) => {
      const own = loop.map((part): Stretch => ({ from: part.from, to: part.to, parts: [part], ...started(part.was) }))
      const stretches = back(here, stepped(here, taken(joined(own))))
      for (const stretch of stretches) {
        for (const { was, from, to } of stretch.parts) {
          if (runOf(was) === runOf(stretch)) continue
          surround(was, point(to), point(from))
          surround(stretch, point(from), point(to))
        }
      }
      const tips = stretches.map((a, i) => {
        const b = after(stretches, i)
        if (!wereNeighbours(a, b) || !isSame(a.parts.at(-1)!.was, a) || !isSame(b.parts[0]!.was, b)) return tipAt(here.points[a.to]!, a, b)
        staying.add(b.parts[0]!.was.start)
        return b.parts[0]!.was.start
      })
      return stretches.map(({ side, run, isHeld }, i): Edge => ({ side, run, isHeld, start: tips.at(i - 1)!, end: tips[i]! }))
    })
    for (const loop of loops) {
      for (const [i, edge] of loop.entries()) if (!staying.has(edge.end)) finish(edge.end, edge, after(loop, i), point(spots.get(edge.end)!))
    }
    const present = new Set(settled.flat().map(({ side }) => side))
    for (const { side } of loops.flat()) if (!present.has(side) && (sides[side]!.runs.at(-1)?.from ?? -Infinity) > height + LEVEL) waiting.add(side)
    loops = settled
  }

  /** The next height at which a side starts, changes or disappears, or at which an inner corner reaches another side. */
  const nextStop = (): number => {
    const edges = loops.flat()
    let stop = Infinity
    for (const edge of edges) {
      const length = dot(minus(placeOf(edge.end), placeOf(edge.start)), alongOf(edge))
      const growth = dot(minus(edge.end.speed, edge.start.speed), alongOf(edge))
      stop = Math.min(stop, nextRunOf(edge)?.from ?? Infinity, growth < -1e-12 ? height - Math.max(0, length) / growth : Infinity)
    }
    for (const loop of loops) {
      for (const [i, before] of loop.entries()) {
        const next = after(loop, i)
        for (const own of waiting.size > 0 ? entering(before, next) : []) {
          for (const [k, run] of sides[own]!.runs.entries()) {
            const { length, growth } = lengthOf(own, run, before, next, before.end)
            const at = Math.max(height, run.from, growth > 0 ? height - length / growth : Infinity)
            if (at < (sides[own]!.runs[k + 1]?.from ?? Infinity)) stop = Math.min(stop, at)
          }
        }
        if (cross(alongOf(before), alongOf(next)) > PARALLEL) continue
        const tip = before.end
        for (const edge of edges) {
          if (edge === before || edge === next) continue
          const inwards = leftOf(alongOf(edge))
          const far = dot(minus(placeOf(tip), placeOf(edge.start)), inwards)
          const pace = speedOf(edge) - dot(tip.speed, inwards)
          const at = height + far / pace
          if (far < SAME || pace < 1e-12 || at >= stop) continue
          const start = placeOf(edge.start, at)
          const place = dot(minus(placeOf(tip, at), start), alongOf(edge))
          if (place > -SAME / 2 && place < dot(minus(placeOf(edge.end, at), start), alongOf(edge)) + SAME / 2) stop = at
        }
      }
    }
    return stop
  }

  const close = () => {
    for (const loop of loops) {
      for (const [i, edge] of loop.entries()) {
        const [from, to] = [net.id(placeOf(edge.start)), net.id(placeOf(edge.end))]
        surround(edge, to, from)
        finish(edge.end, edge, after(loop, i), to)
      }
    }
  }

  const corners = () => loops.map((loop) => loop.map(({ start, side }): Corner => ({ point: net.id(placeOf(start)), side })))
  if (height === Infinity) return { faces, rest: corners(), sides }
  settle()
  for (let left = STOPS * (1 + outline.flat().length); left > 0 && loops.length > 0; left--) {
    const stop = Math.min(until, nextStop())
    if (stop === Infinity) break
    height = stop
    settle()
    if (stop < until) continue
    close()
    break
  }
  return { faces, rest: corners(), sides }
}

/** Neighbours that do the same are one. */
function joined(stretches: Stretch[]): Stretch[] {
  const first = stretches.findIndex((stretch, i) => !isSame(stretches.at(i - 1)!, stretch))
  if (first < 0) return stretches
  const result: Stretch[] = []
  for (const stretch of [...stretches.slice(first), ...stretches.slice(0, first)]) {
    const last = result.at(-1)
    if (last && isSame(last, stretch)) result[result.length - 1] = { ...last, to: stretch.to, parts: [...last.parts, ...stretch.parts] }
    else result.push(stretch)
  }
  return result
}
