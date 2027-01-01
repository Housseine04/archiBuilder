import type { Point } from '../core/types'
import { clean } from '../core/values'
import { cross, dot, from as going, gap, meet, minus, towards } from '../edit/plane'
import { figureOf, metres, unitOfThickness } from './figures'
import type { Of, Place, Thing, Unit } from './types'

/** A wall of a plan, in metres. External walls follow their outer face, with the inside on their left. */
export interface DrawnWall {
  thing: Of<'wall'>
  points: Point[]
}

/** Steeper than this, a wall is meant to be slanted: aside for along. */
const STRAIGHT = 0.05
/** How far an end is from the line of the wall that it stops at, when nobody wrote how thick this wall is, in metres. Nothing of it stays in the project. */
const THICKEST = 0.6

/** Walls as they were meant: straight along the sheet, on the same lines, and meeting at their ends. */
export function drawnWalls(things: readonly Thing[], place: Place, unit: Unit | null): DrawnWall[] {
  const walls = things.flatMap((thing) => (thing.kind === 'wall' ? [{ thing, spots: thing.points.map((at): Spot => ({ at, x: 0, y: 0 })) }] : []))
  const halves = new Map(walls.map(({ thing }) => {
    const figure = thing.thickness === undefined ? null : figureOf(thing.thickness)
    const written = figure?.unit ?? unitOfThickness(thing.thickness, unit)
    return [thing, thing.role === 'external' ? 0 : figure && written ? metres(figure, written) / 2 : null] as const
  }))
  for (const axis of ['x', 'y'] as const) straighten(walls.map(({ thing, spots }) => ({ spots, half: halves.get(thing)! })), axis, place)
  const drawn = walls.map(({ thing, spots }): DrawnWall => ({ thing, points: spots.map(({ x, y }): Point => [x, y]) }))
  for (const wall of drawn) for (const end of ['start', 'end'] as const) joinEnd(wall, end, drawn, place.precision)
  const external = drawn.filter(({ thing }) => thing.role === 'external')
  return drawn.filter(({ points }) => points.every((point, i) => i === 0 || gap(point, points[i - 1]!) > 0.01))
    .map((wall) => (wall.thing.role === 'external' && !isInsideLeft(wall, external) ? { ...wall, points: wall.points.toReversed() } : wall))
}

interface Spot {
  at: Point
  x: number
  y: number
}

/**
 * Gives one coordinate to all the points that share a line: those of a straight wall, and of the walls that go on along it.
 * Figures measure from face to face, so a wall drawn by its axis is half its thickness (`half`) away from where they end.
 */
function straighten(walls: ReadonlyArray<{ spots: Spot[]; half: number | null }>, axis: 'x' | 'y', { measured, written, precision }: Place): void {
  const index = axis === 'x' ? 0 : 1
  const lines: Array<{ spots: Spot[]; half: number | null }> = []
  for (const { spots, half } of walls) {
    let line = [spots[0]!]
    for (const [i, spot] of spots.entries()) {
      if (i === 0) continue
      const [a, b] = [measured(spots[i - 1]!.at), measured(spot.at)]
      const [aside, along] = [Math.abs(a[index] - b[index]), Math.abs(a[1 - index]! - b[1 - index]!)]
      if (aside <= Math.max(along * STRAIGHT, precision) && along > aside) line.push(spot)
      else {
        lines.push({ spots: line, half })
        line = [spot]
      }
    }
    lines.push({ spots: line, half })
  }
  const placed = lines.map(({ spots, half }) => {
    const from = mean(spots.map(({ at }) => measured(at)[index]))
    const exact = half === null ? [] : written[index].flatMap((one) => (half === 0 ? [one] : [one - half, one + half])).filter((one) => Math.abs(one - from) <= precision)
    return { spots, from, exact: exact.sort((a, b) => Math.abs(a - from) - Math.abs(b - from))[0] }
  }).sort((a, b) => a.from - b.from)
  // Neighbours on the same line take the place that is written, or else the middle of all.
  for (let i = 0; i < placed.length;) {
    let end = i + 1
    while (end < placed.length && placed[end]!.from - placed[i]!.from <= precision) end++
    const group = placed.slice(i, end)
    const middle = Math.round(mean(group.map(({ from }) => from)) * 100) / 100
    for (const { spots, from, exact } of group) {
      const shared = exact ?? group.flatMap((one) => one.exact ?? []).sort((a, b) => Math.abs(a - from) - Math.abs(b - from))[0] ?? middle
      for (const spot of spots) spot[axis] = clean(shared)
    }
    i = end
  }
}

const mean = (values: readonly number[]) => values.reduce((sum, one) => sum + one, 0) / values.length

/** Takes an end to the line of the wall that it stops at, along its own direction. */
function joinEnd(wall: DrawnWall, end: 'start' | 'end', walls: readonly DrawnWall[], precision: number): void {
  const last = end === 'start' ? 0 : wall.points.length - 1
  const [at, before] = [wall.points[last]!, wall.points[end === 'start' ? 1 : last - 1]!]
  const direction = towards(before, at)
  let best: { at: Point; gap: number } | null = null
  for (const other of walls) {
    if (other === wall) continue
    const reach = (other.thing.role === 'external' ? THICKEST : THICKEST / 2) + precision
    other.points.slice(1).forEach((b, i) => {
      const a = other.points[i]!
      const along = towards(a, b)
      const crossing = Math.abs(cross(direction, along)) < 0.1 ? null : meet(at, direction, a, along)
      if (!crossing) return
      const past = dot(minus(crossing, a), along)
      const far = gap(crossing, at)
      if (far > reach || past < -reach || past > gap(a, b) + reach || (best && best.gap <= far)) return
      best = { at: [clean(crossing[0]), clean(crossing[1])], gap: far }
    })
  }
  const found = best as { at: Point } | null
  if (found && gap(found.at, before) > 0.01) wall.points[last] = found.at
}

/** Counts the façades on the way out: an odd number means that one starts inside. */
function isInsideLeft({ points }: DrawnWall, external: readonly DrawnWall[]): boolean {
  const longest = points.slice(1).map((b, i) => [points[i]!, b] as const).sort(([a, b], [c, d]) => gap(c, d) - gap(a, b))[0]!
  const direction = towards(...longest)
  const middle = going(longest[0], direction, gap(...longest) * 0.47)
  const crossed = (side: 1 | -1) => {
    const out: Point = [-direction[1] * side, direction[0] * side]
    const start = going(middle, out, 0.02)
    return external.flatMap(({ points }) => points.slice(1).filter((b, i) => {
      const a = points[i]!
      const [p, q] = [cross(out, minus(a, start)), cross(out, minus(b, start))]
      if (p > 0 === q > 0) return false
      const at = a[0] * (q / (q - p)) - b[0] * (p / (q - p))
      const up = a[1] * (q / (q - p)) - b[1] * (p / (q - p))
      return dot(minus([at, up], start), out) > 0
    })).length
  }
  return crossed(1) % 2 === 1 || crossed(-1) % 2 === 0
}

/** The line of a stair or of a railing, straight along the sheet where it was meant to be. */
export function squared(points: readonly Point[], precision: number): Point[] {
  const next = points.map(([x, y]) => [x, y] as [number, number])
  next.slice(1).forEach((b, i) => {
    const a = next[i]!
    for (const axis of [0, 1] as const) if (Math.abs(a[axis] - b[axis]) <= precision && Math.abs(a[1 - axis]! - b[1 - axis]!) > precision) b[axis] = a[axis]
  })
  return next
}
