import type { Point } from '../core/types'
import type { Polygon } from '../plan'
import { partsOf, ringsOf } from './region'

/** Distance between two turns of the insulation sign, compared with the thickness it fills. */
const STEP = 0.55
/** On paper, in millimetres: the sign stays readable in thick layers, and is left out where it would be a blot. */
const LARGEST_STEP = 2
const THINNEST = 0.7
/** What leaves the layer by less than this cannot be seen. */
const UNSEEN = 0.05
/** Longer than any sheet, to find where a line leaves a shape. */
const FAR = 5000
/** A face that turns less than this from one side to the next is round. */
const ROUND = Math.cos((20 * Math.PI) / 180)

interface Side {
  at: Point
  /** Length 1. The shape is on the left. */
  direction: Point
  /** From the start of the face, and its own. */
  start: number
  length: number
}

/** A face of a layer, which is one side or several that turn little by little. */
interface Face {
  sides: Side[]
  thickness: number
  /** The stretch where the other face is present. */
  from: number
  to: number
}

/** The zigzag of an insulation layer, from one face to the other. Everything is on paper, in millimetres. */
export function insulation(layer: Polygon): Point[][] {
  const filled: Polygon[] = []
  const faces = facesOf(layer).sort((a, b) => a.thickness - b.thickness)
  return faces.flatMap(({ sides, thickness, from, to }) => {
    if (thickness < THINNEST) return []
    const bends = sides.slice(1).map(({ start }) => start)
    const place = (along: number, across: number) => placeOn(sides, along, across)
    // The sign goes on through a corner, and stops where the layer becomes thicker or thinner.
    const others = faces.filter((face) => Math.abs(face.thickness - thickness) > UNSEEN && face.to - face.from >= face.thickness).map(stretchOf)
    const on = (start: number, towards: number) => {
      const [first] = partsOf([place(start, thickness / 2), place(towards, thickness / 2)], others, 'outside')
      return first && Math.abs(alongOf(sides, first[0]!) - start) < UNSEEN ? alongOf(sides, first[1]!) : start
    }
    const whole = partsOf([on(from, from - FAR), from, ...bends, to, on(to, to + FAR)].map((along) => place(along, thickness / 2)), [layer], 'inside')
    return whole.flatMap((points) => partsOf(points, filled, 'outside')).flatMap((part) => {
      const [start, end] = [alongOf(sides, part[0]!), alongOf(sides, part.at(-1)!)]
      if (end <= from || start >= to || end - start < thickness) return []
      const stops = [start, ...bends.filter((bend) => bend > start && bend < end), end]
      filled.push({ outer: [...stops.map((along) => place(along, 0)), ...stops.reverse().map((along) => place(along, thickness))], holes: [] })
      const count = Math.max(2, Math.round((end - start) / Math.min(LARGEST_STEP, thickness * STEP)))
      const zigzag = Array.from({ length: count + 1 }, (_, i) => place(start + ((end - start) * i) / count, i % 2 === 0 ? 0 : thickness))
      return partsOf(zigzag, [layer], 'inside', UNSEEN)
    })
  })
}

/** What is between a face and the one behind it. */
const stretchOf = ({ sides, thickness, from, to }: Face): Polygon => {
  const stops = [from, ...sides.slice(1).map(({ start }) => start).filter((bend) => bend > from && bend < to), to]
  return { outer: [...stops.map((along) => placeOn(sides, along, 0)), ...stops.reverse().map((along) => placeOn(sides, along, thickness))], holes: [] }
}

/** Straight faces that look at each other, and round ones with what is behind their middle. */
function facesOf(layer: Polygon): Face[] {
  const runs = ringsOf(layer).flatMap(runsOf)
  const all = runs.flat()
  const straight = runs.flatMap((run) => (run.length === 1 ? run : []))
  return [
    ...straight.flatMap((side, i) => straight.slice(i + 1).flatMap((other) => {
      const [dx, dy] = side.direction
      if (dx * other.direction[0] + dy * other.direction[1] > -0.99999) return []
      const [x, y] = [other.at[0] - side.at[0], other.at[1] - side.at[1]]
      const thickness = dx * y - dy * x
      const [from, to] = [Math.max(0, x * dx + y * dy - other.length), Math.min(side.length, x * dx + y * dy)]
      return thickness > 0 && to - from > thickness / 2 ? [{ sides: [side], thickness, from, to }] : []
    })),
    ...runs.filter((run) => run.length > 1).flatMap((sides) => {
      const { start, length } = sides.at(-1)!
      const to = start + length
      const thickness = depthAt(all, placeOn(sides, to / 2, 0), acrossAt(sides, to / 2))
      return to > thickness / 2 ? [{ sides, thickness, from: 0, to }] : []
    }),
  ]
}

/** The sides of a ring, those of a round face together. */
function runsOf(ring: readonly Point[]): Side[][] {
  const sides = ring.flatMap((at, i): Side[] => {
    const next = ring[(i + 1) % ring.length]!
    const length = Math.hypot(next[0] - at[0], next[1] - at[1])
    return length > 0 ? [{ at, direction: [(next[0] - at[0]) / length, (next[1] - at[1]) / length], start: 0, length }] : []
  })
  const goesOn = (i: number) => {
    const [[ax, ay], [bx, by]] = [sides.at(i - 1)!.direction, sides[i]!.direction]
    return ax * bx + ay * by > ROUND
  }
  const first = Math.max(0, sides.findIndex((_, i) => !goesOn(i)))
  const runs: Side[][] = []
  sides.forEach((_, k) => {
    const i = (first + k) % sides.length
    const run = runs.at(-1)
    const before = run?.at(-1)
    if (run && before && goesOn(i)) run.push({ ...sides[i]!, start: before.start + before.length })
    else runs.push([sides[i]!])
  })
  return runs
}

/** How far the shape goes on from a place on its edge. */
function depthAt(sides: readonly Side[], [x, y]: Point, [dx, dy]: Point): number {
  return Math.min(...sides.flatMap(({ at, direction: [ex, ey], length }) => {
    const cross = dx * ey - dy * ex
    const [px, py] = [at[0] - x, at[1] - y]
    const [depth, along] = [(px * ey - py * ex) / cross, (px * dy - py * dx) / cross]
    return depth > UNSEEN && along >= 0 && along <= length ? [depth] : []
  }))
}

/** A place beside a face. Before its start and after its end, the face goes straight on. */
function placeOn(sides: readonly Side[], along: number, across: number): Point {
  const { at, direction: [dx, dy], start } = sides.findLast((side) => side.start <= along) ?? sides[0]!
  const [nx, ny] = acrossAt(sides, along)
  return [at[0] + dx * (along - start) + nx * across, at[1] + dy * (along - start) + ny * across]
}

/** Square to a face, towards the shape. It turns little by little along a round one, from the middle of a side to the middle of the next. */
function acrossAt(sides: readonly Side[], along: number): Point {
  const middle = ({ start, length }: Side) => start + length / 2
  const after = sides.findIndex((side) => middle(side) > along)
  const [a, b] = [sides[after === -1 ? sides.length - 1 : Math.max(0, after - 1)]!, sides.at(after)!]
  const t = a === b ? 0 : (along - middle(a)) / (middle(b) - middle(a))
  const turned = (axis: 0 | 1) => a.direction[axis] * (1 - t) + b.direction[axis] * t
  const [x, y] = [turned(0), turned(1)]
  const length = Math.hypot(x, y)
  return [-y / length, x / length]
}

/** How far along a face a place beside it is. */
function alongOf(sides: readonly Side[], [x, y]: Point): number {
  const places = sides.map(({ at, direction: [dx, dy], start, length }, i) => {
    const along = (x - at[0]) * dx + (y - at[1]) * dy
    const on = Math.min(i === sides.length - 1 ? Infinity : length, Math.max(i === 0 ? -Infinity : 0, along))
    return { along: start + on, away: Math.hypot(at[0] + dx * on - x, at[1] + dy * on - y) }
  })
  return places.reduce((best, one) => (one.away < best.away ? one : best)).along
}
