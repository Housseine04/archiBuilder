import { flatten } from '../core/path'
import { cornersOf, flightsOf, type Flights } from '../core/stairs'
import type { Path, Point, Project, Stair } from '../core/types'
import { pathLength } from '../plan'
import type { Block, Kit, Surface, Volume } from './kit'
import { flat, missingValues, readingOf, shapeOf } from './reading'
import { ribbon, stationsOf } from './ribbon'
import type { Shape } from './types'

/** Largest gap between a curved stair and the short straight parts that replace it. */
const ARC_GAP = 0.003
/** Two places closer than this along the centre line are one. */
const SAME = 1e-4
/** Places across the stair, from left to right, that follow the twist of the underside in the turns. */
const ACROSS = [0, 0.08, 0.25, 0.5, 0.75, 0.92, 1]

/**
 * The steps, the landings and the waist as one volume. The goings are equal along the centre line, also in the turns, where the
 * steps turn around the inside corner unless there is a landing. The last riser is the edge of the floor where the stair arrives.
 */
export function makeStair(project: Project, stair: Stair, kit: Kit): Shape {
  const read = readingOf(project)
  const from = read.height(stair.from, 'le décalage de son départ')
  const to = read.height(stair.to, 'le décalage de son arrivée')
  const width = read.value(stair.width, 'sa largeur')
  const risers = read.value(stair.risers, 'son nombre de contremarches')
  const thickness = read.value(stair.thickness, "l'épaisseur de sa paillasse")
  const half = Number.isNaN(width) ? 0 : width / 2
  const outline = ribbon(stair.path, 0, pathLength(stair.path), half, -half)
  const without = (reason: string) => flat(project, stair, reason, outline, from)
  if (read.unknown.length > 0) return without(missingValues(read.unknown))
  if (to - from < 1e-6) return without("son arrivée n'est pas plus haute que son départ")
  if (risers < 2) return without('il faut au moins deux contremarches')
  const shared = flightsOf(stair, width, risers)
  if ('reason' in shared) return without(shared.reason)
  const sizes = { riser: (to - from) / risers, thickness }
  const volume = shared.flights.length > 1 ? withLandings(stair.path, half, shared, from, sizes, kit) : inOneFlight(stair.path, half, risers, from, sizes, kit)
  return volume ? shapeOf(stair, [{ role: 'step', finish: null, ...volume }]) : without('son tracé tourne trop court pour sa largeur')
}

interface Sizes {
  riser: number
  thickness: number
}

function inOneFlight(path: Path, half: number, risers: number, from: number, sizes: Sizes, kit: Kit): Volume | null {
  const across = acrossOf(flatten(path, false, ARC_GAP), half)
  return across && kit.close(surfaceOf(across, { risers, foot: from, sole: from, tail: 0 }, sizes))
}

/** The waist of a flight goes on under the landing until it meets its underside, as it is built. */
function withLandings(path: Path, half: number, { flights }: Flights, from: number, sizes: Sizes, kit: Kit): Volume | null {
  const corners = cornersOf(path)
  const surfaces: Surface[] = []
  const landings: Block[] = []
  let foot = from
  let sole = from
  for (const [i, flight] of flights.entries()) {
    const next = flights[i + 1]
    const high = foot + flight.risers * sizes.riser
    const turns = next ? corners.filter(({ at }) => at > flight.to && at < next.from) : []
    if (flight.risers > 1) {
      const across = acrossOf(stationsOf(path, flight.from, flight.to).map(({ at }) => at), half)
      if (!across) return null
      const [turn] = turns
      const depth = turn ? turn.at - flight.to + half * Math.min(1, Math.tan(Math.abs(turn.turn) / 2)) : 0
      surfaces.push(surfaceOf(across, { risers: flight.risers, foot, sole, tail: depth }, sizes))
    }
    if (!next) break
    sole = Math.max(from, high - sizes.thickness)
    landings.push({
      polygons: turns.flatMap((_, k) => ribbon(path, turns[k - 1]?.at ?? flight.to, turns[k + 1]?.at ?? next.from, half, -half) ?? []),
      low: sole, high,
    })
    foot = high
  }
  return kit.unite(surfaces, landings)
}

interface Across {
  length: number
  /** The distances where the outside edge turns. */
  corners: number[]
  /** The two ends of a line across the stair, at a distance along its centre. */
  at(distance: number): [left: Point, right: Point]
}

/** Null when the stair turns so sharply that its inside edge would cross itself. */
function acrossOf(points: readonly Point[], half: number): Across | null {
  let length = 0
  const parts = points.slice(1).map((to, i) => {
    const from = points[i]!
    const own = Math.hypot(to[0] - from[0], to[1] - from[1])
    const start = length
    length += own
    return { from, start, length: own, direction: [(to[0] - from[0]) / own, (to[1] - from[1]) / own] as Point }
  })
  const turns = parts.slice(1).map((next, i) => {
    const { direction: [ax, ay] } = parts[i]!
    const [bx, by] = next.direction
    const [turn, along] = [ax * by - ay * bx, ax * bx + ay * by]
    const side = Math.sign(turn)
    // The lines across the stair turn around the inside corner, from this far before the corner to as far after it.
    const reach = along < -0.999 ? Infinity : half * Math.abs(turn) / (1 + along)
    const inside: Point = [next.from[0] - ax * reach - ay * half * side, next.from[1] - ay * reach + ax * half * side]
    return { at: next.start, reach, side, inside }
  })
  const isTooTight = parts.some(({ length }, i) => (turns[i - 1]?.reach ?? 0) + (turns[i]?.reach ?? 0) > length + 1e-6)
  if (parts.length === 0 || isTooTight) return null
  return {
    length,
    corners: turns.filter(({ side }) => side !== 0).map(({ at }) => at),
    at(distance) {
      const part = parts.findLast(({ start }) => start <= distance) ?? parts[0]!
      const [dx, dy] = part.direction
      const [x, y] = [part.from[0] + dx * (distance - part.start), part.from[1] + dy * (distance - part.start)]
      const turn = turns.find(({ at, reach }) => Math.abs(at - distance) < reach)
      if (!turn) return [[x - dy * half, y + dx * half], [x + dy * half, y - dx * half]]
      const { inside } = turn
      const outside: Point = [2 * x - inside[0], 2 * y - inside[1]]
      return turn.side > 0 ? [inside, outside] : [outside, inside]
    },
  }
}

/** The line across the stair, also beyond its last riser. */
function straightOn(at: Across['at'], length: number, distance: number): [left: Point, right: Point] {
  const [left, right] = at(Math.min(distance, length))
  const beyond = Math.max(0, distance - length) / Math.hypot(left[0] - right[0], left[1] - right[1])
  const [dx, dy] = [(left[1] - right[1]) * beyond, (right[0] - left[0]) * beyond]
  return [[left[0] + dx, left[1] + dy], [right[0] + dx, right[1] + dy]]
}

const between = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

interface Rise {
  risers: number
  /** Heights of the floor in front of the first riser, and under which the waist does not go. */
  foot: number
  sole: number
  /** How far the last tread may go straight on under a landing. */
  tail: number
}

function surfaceOf({ length, corners, at }: Across, { risers, foot, sole, tail }: Rise, { riser, thickness }: Sizes): Surface {
  const going = length / (risers - 1)
  /** The thickness is square to the slope: this is its height. */
  const waist = (thickness * Math.hypot(going, riser)) / going
  const underside = (distance: number) => Math.max(sole, foot + (distance / going) * riser - waist)
  /** Where the underside is at a height. */
  const reached = (height: number) => ((height - foot + waist) / riser) * going
  const end = length + Math.min(tail, reached(foot + risers * riser - thickness) - length)
  const places = [...Array.from({ length: risers }, (_, i) => i * going), ...corners, reached(sole), end]
    .filter((distance) => distance < end + SAME)
    .sort((a, b) => a - b)
    .filter((distance, i, all) => i === 0 || distance - all[i - 1]! > SAME)
  const lines = places.map((distance, i) => {
    const next = places[i + 1]
    const climbed = next === undefined ? undefined : Math.min(risers, Math.floor((distance + next) / 2 / going) + 1)
    return { ends: straightOn(at, length, distance), under: underside(distance), top: climbed === undefined ? undefined : foot + climbed * riser }
  })

  const positions: number[] = []
  const indices: number[] = []
  const found = new Map<string, number>()
  const vertex = ([x, y]: Point, z: number) => {
    const key = [x, y, z].map((value) => Math.round(value * 1e6)).join()
    const index = found.get(key) ?? positions.push(x, y, z) / 3 - 1
    found.set(key, index)
    return index
  }
  /** A flat face, anticlockwise seen from outside, cut from its first corner. */
  const face = (...corners: number[]) => {
    for (let i = 2; i < corners.length; i++) {
      const [a, b, c] = [corners[0]!, corners[i - 1]!, corners[i]!]
      if (a !== b && b !== c && c !== a) indices.push(a, b, c)
    }
  }
  lines.forEach(({ ends: [left, right], under, top }, i) => {
    const before = i === 0 ? under : lines[i - 1]!.top!
    const next = lines[i + 1]
    const edge = ACROSS.map((t) => vertex(between(left, right, t), under))
    if (top === undefined || !next) return face(vertex(right, before), ...edge.reverse(), vertex(left, before))
    if (i === 0) face(vertex(left, top), ...edge, vertex(right, top))
    else if (top > before) face(vertex(left, before), vertex(right, before), vertex(right, top), vertex(left, top))
    const [nextLeft, nextRight] = next.ends
    face(vertex(left, top), vertex(right, top), vertex(nextRight, top), vertex(nextLeft, top))
    for (let k = 1; k < ACROSS.length; k++) {
      const [a, b] = [ACROSS[k - 1]!, ACROSS[k]!]
      face(
        vertex(between(left, right, a), under), vertex(between(nextLeft, nextRight, a), next.under),
        vertex(between(nextLeft, nextRight, b), next.under), vertex(between(left, right, b), under),
      )
    }
    face(vertex(nextRight, next.under), vertex(nextRight, top), vertex(right, top), vertex(right, before), vertex(right, under))
    face(vertex(nextLeft, next.under), vertex(left, under), vertex(left, before), vertex(left, top), vertex(nextLeft, top))
  })
  return [positions, indices]
}
