import type { Point } from '../core/types'
import { cancel, createNet, cross, dot, leftOf, minus, moved, SAME, trace, type Net, type Piece } from './net'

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
  /** Names the plane that it draws. */
  face: number
}

/** Sides on the same line with the same runs must be the same side. */
export interface Side {
  at: Point
  /** Length 1, with the roof on the left. */
  along: Point
  /** From the lowest to the highest. Below the first one, and always when there is none, the side stands still. */
  runs: readonly Run[]
  /** Around an inner corner, its plane goes on below its start, to meet that of a neighbour that starts lower. */
  reaches: boolean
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
/** Whether a corner was between them before. */
const wereNeighbours = (a: Stretch, b: Stretch) => a.parts.length > 0 && a.parts.at(-1)!.was.end === b.parts[0]?.was.start

/** Raises the edge of a roof until nothing is left, or until a height. */
export function rise(net: Net, outline: ReadonlyArray<readonly Corner[]>, given: readonly Side[], until = Infinity): Risen {
  const sides = [...given]
  const faces = new Map<number, Piece[]>()
  let height = Math.min(until, ...outline.flat().flatMap(({ side }) => sides[side]!.runs[0]?.from ?? []))
  let loops = outline.map((corners) => {
    const tips = corners.map(({ point }): Tip => ({ born: point, at: net.points[point]!, height, speed: [0, 0] }))
    return corners.map(({ side }, i): Edge => ({ side, run: -1, isHeld: false, start: tips[i]!, end: after(tips, i) }))
  })

  const alongOf = ({ side }: State) => sides[side]!.along
  const isFlush = (a: State, b: State) => isSameWay(alongOf(a), alongOf(b))
  const runOf = ({ side, run }: State) => sides[side]!.runs[run]
  const nextRunOf = ({ side, run, isHeld }: State) => (isHeld ? undefined : sides[side]!.runs[run + 1])
  const speedOf = (state: State) => runOf(state)?.speed ?? 0
  const offsetAt = (run: Run | undefined) => (run ? run.offset + run.speed * (height - run.from) : 0)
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

  /** Two sides that come to one line go on with the slope of the faster one, so that no wall appears in the middle of a roof. */
  const taken = (stretches: Stretch[]): Stretch[] => {
    const i = stretches.findIndex((a, i) => {
      const b = after(stretches, i)
      return isFlush(a, b) && speedOf(a) !== speedOf(b) && !wereNeighbours(a, b)
    })
    if (i < 0) return stretches
    const j = (i + 1) % stretches.length
    const [winner, loser] = speedOf(stretches[i]!) > speedOf(stretches[j]!) ? [i, j] : [j, i]
    const { side, run, isHeld } = stretches[winner]!
    return taken(joined(stretches.with(loser, { ...stretches[loser]!, side, run, isHeld })))
  }

  /** Two sides that were drawn on one line and have different slopes are kept apart by an upright step. */
  const stepped = (here: Net, stretches: Stretch[]): Stretch[] => stretches.flatMap((a, i) => {
    const b = after(stretches, i)
    if (!isFlush(a, b) || speedOf(a) === speedOf(b)) return [a]
    const inwards = leftOf(alongOf(a))
    const along: Point = speedOf(a) > speedOf(b) ? [-inwards[0], -inwards[1]] : inwards
    const side = sides.push({ at: here.points[a.to]!, along, runs: [], reaches: false }) - 1
    return [a, { side, run: -1, isHeld: true, from: a.to, to: a.to, parts: [] }]
  })

  /** At an inner corner, the plane of a side that starts higher goes on below, over the edge of the one that starts now. */
  const reaching = (here: Net, stretches: Stretch[]): Stretch[] => stretches.flatMap((own, i) => {
    const { side, run, parts } = own
    if (run !== 0 || !sides[side]!.reaches || !parts.every(({ was }) => was.side === side && was.run === -1 && !was.isHeld)) return [own]
    const held: State = { side, run: -1, isHeld: true }
    let [low, high, middle] = [[] as Stretch[], [] as Stretch[], own]
    for (const isAfter of [true, false]) {
      const other = isAfter ? after(stretches, i) : stretches.at(i - 1)!
      const [first] = sides[other.side]!.runs
      const turn = cross(alongOf(own), alongOf(other)) * (isAfter ? 1 : -1)
      if (other.run !== -1 || other.isHeld || !first || first.from <= height + LEVEL || !sides[other.side]!.reaches || turn > -PARALLEL) continue
      const corner = here.points[isAfter ? own.to : own.from]!
      const at = moved(corner, meeting(own, other, 0, offsetAt(first)))
      const covered = dot(minus(at, corner), alongOf(own)) * (isAfter ? -1 : 1)
      const room = dot(minus(here.points[middle.to]!, here.points[middle.from]!), alongOf(own))
      if (covered < 2 * SAME || covered > room - 10 * SAME) continue
      const spot = here.id(at)
      const [before, next] = divided(here, middle, spot)
      const early: Stretch = { side: other.side, run: 0, isHeld: false, from: spot, to: spot, parts: [] }
      if (isAfter) [middle, high] = [before, [early, { ...next, ...held }]]
      else [low, middle] = [[{ ...before, ...held }, early], next]
    }
    return [...low, middle, ...high]
  })

  const divided = (here: Net, stretch: Stretch, spot: number): [Stretch, Stretch] => {
    const along = alongOf(stretch)
    const place = (one: number) => dot(here.points[one]!, along)
    const [before, next]: [Part[], Part[]] = [[], []]
    for (const part of stretch.parts) {
      if (part.to === spot || place(part.to) < place(spot)) before.push(part)
      else if (part.from === spot || place(part.from) > place(spot)) next.push(part)
      else {
        before.push({ ...part, to: spot })
        next.push({ ...part, from: spot })
      }
    }
    return [{ ...stretch, to: spot, parts: before }, { ...stretch, from: spot, parts: next }]
  }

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
      const stretches = reaching(here, stepped(here, taken(joined(own))))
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

/** The pieces of a line between the points that lie on it. */
export function cutAt(points: readonly Point[], numbers: readonly number[], from: number, to: number): Piece[] {
  if (from === to) return []
  const [a, b] = [points[from]!, points[to]!]
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  const along: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
  const on = numbers.flatMap((number) => {
    if (number === from || number === to) return []
    const gap = minus(points[number]!, a)
    const place = dot(gap, along)
    return place > 0 && place < length && Math.abs(cross(along, gap)) < SAME ? [{ number, place }] : []
  })
  const stops = [from, ...on.sort((p, q) => p.place - q.place).map(({ number }) => number), to]
  return stops.slice(1).map((number, i) => ({ from: stops[i]!, to: number }))
}
