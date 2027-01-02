import { metres } from './french'
import { pointAt, segmentsOf } from './path'
import type { Element, Height, Id, Path, Project, Railing, Slab, Stair, Storey } from './types'
import { groupBy, heightOf, resolve } from './values'

/** The steps follow a bend of the centre line that is gentler than this, in radians. A sharper one is a corner. */
const BEND = (5 * Math.PI) / 180
/** Lengths that differ by less than this are the same, in metres. */
const SAME = 1e-6
/** Heights that differ by less than this are those of one floor, in metres. */
const SAME_FLOOR = 0.01

export interface Corner {
  /** Distance along the centre line. */
  at: number
  /** In radians, positive to the left. */
  turn: number
}

/** Steps between two flat places. The last riser is the edge of a landing, or of the floor where the stair arrives. */
export interface Flight {
  /** Distances along the centre line of the first and of the last riser. */
  from: number
  to: number
  risers: number
}

export interface Flights {
  flights: Flight[]
  /** The length of a step on the centre line: the shortest one, where landings of a given size leave flights whose steps differ. */
  going: number
  /** The lengths left between two corners where no step fits, so that they share one landing. The well of a U is not one of them. */
  tight: number[]
}

/** The length of a step of one flight. None when it is a single riser between two landings. */
export const goingOf = ({ from, to, risers }: Flight): number => (risers > 1 ? (to - from) / (risers - 1) : 0)

/** The corners of a centre line. */
export function cornersOf(path: Path): Corner[] {
  let at = 0
  return segmentsOf(path, false).slice(0, -1).flatMap(({ length }) => {
    at += length
    const [[ax, ay], [bx, by]] = [pointAt(path, at - SAME).direction, pointAt(path, at + SAME).direction]
    const turn = Math.atan2(ax * by - ay * bx, ax * bx + ay * by)
    return Math.abs(turn) > BEND ? [{ at, turn }] : []
  })
}

/** How far the steps that turn go before and after a corner. */
const turning = ({ turn }: Corner, width: number) => (width / 2) * Math.tan(Math.abs(turn) / 2)
/** How far a landing goes before and after a corner: up to the inside of the turn, and never less than a square. */
const reachOf = (corner: Corner, width: number) => Math.max(width / 2, turning(corner, width))

/** A flat place between two distances along the centre line. What was given stays where it is, the others take what the steps leave. */
interface Landing {
  from: number
  to: number
  isGiven: boolean
  /** Of its corner. */
  turn: number
}

/** The landings whose place and length are given. Undefined while one of them is not known. */
function givenLandings(project: Project, { landings = [] }: Stair): Landing[] | undefined {
  const known = landings.flatMap(({ at, length }): Landing[] => {
    const [from, long] = [resolve(project, at), resolve(project, length)]
    return from === undefined || long === undefined ? [] : [{ from, to: from + long, isGiven: true, turn: 0 }]
  })
  return known.length === landings.length ? known.sort((a, b) => a.from - b.from) : undefined
}

/**
 * Shares the risers between the flights. All the steps have the same length, as large as the shortest flight allows, and the landings
 * of the corners take what is left. Between landings of a given size, the steps fill their flight. Without landings the stair is a
 * single flight. Gives the reason, in French, when it cannot be done, and nothing while a value that it needs is unknown.
 */
export function flightsOf(project: Project, stair: Stair): Flights | { reason: string } | undefined {
  const [risers, wide, given] = [resolve(project, stair.risers), resolve(project, stair.width), givenLandings(project, stair)]
  if (risers === undefined || risers < 2 || !given) return undefined
  const length = segmentsOf(stair.path, false).reduce((sum, one) => sum + one.length, 0)
  const turns = given.length > 0 || stair.corners === 'landing' ? cornersOf(stair.path) : []
  if (given.length === 0 && turns.length === 0) return { flights: [{ from: 0, to: length, risers }], going: length / (risers - 1), tight: [] }
  if (wide === undefined && turns.length > 0) return undefined
  const width = wide ?? 0

  const own = turns.filter(({ at }) => !given.some(({ from, to }) => at > from && at < to))
  const landings = [...given, ...(stair.corners === 'landing' ? own : []).map((corner): Landing => {
    const reach = reachOf(corner, width)
    return { from: corner.at - reach, to: corner.at + reach, isGiven: false, turn: corner.turn }
  })].sort((a, b) => a.from - b.from)
  const reason = misplaced(given, length, turns, width) ?? (stair.corners === 'landing' ? tooNear(own, length, width) : undefined)
  if (reason) return { reason }

  /** The parts between the landings, longest possible. */
  let parts = [undefined, ...landings].map((before, i): Part => {
    const next = landings[i]
    const isBetweenCorners = before?.isGiven === false && next?.isGiven === false
    return {
      from: before?.to ?? 0, to: next?.from ?? length, isBetweenCorners, comesBack: isBetweenCorners && before.turn * next.turn > 0,
      startsThere: before?.isGiven !== false, endsThere: next?.isGiven !== false,
    }
  }).filter((part) => !part.isBetweenCorners || part.to - part.from > SAME)
  const tight: number[] = []
  let counts = shared(parts, risers)
  for (;;) {
    const without = parts.filter(({ isBetweenCorners }, i) => isBetweenCorners && counts[i]! < 2).sort((a, b) => lengthOf(a) - lengthOf(b))[0]
    if (!without) break
    if (!without.comesBack) tight.push(lengthOf(without))
    parts = parts.filter((part) => part !== without)
    counts = shared(parts, risers)
  }

  const needed = Math.max(parts.length + 1, parts.reduce((sum, part) => sum + leastOf(part), 0))
  if (risers < needed) return { reason: `il faut au moins ${needed} contremarches pour ses ${parts.length} volées` }
  const going = Math.min(...parts.flatMap((part, i) => (counts[i]! > 1 ? [lengthOf(part) / (counts[i]! - 1)] : [])))
  if (going < SAME) return { reason: 'ses paliers ne laissent aucune place à ses marches' }
  const flights = parts.map((part, i): Flight => {
    const { from, to, startsThere, endsThere } = part
    const taken = startsThere && endsThere ? lengthOf(part) : (counts[i]! - 1) * going
    const start = startsThere ? from : endsThere ? to - taken : (from + to - taken) / 2
    return { from: start, to: start + taken, risers: counts[i]! }
  })
  return { flights, going, tight }
}

interface Part {
  from: number
  to: number
  isBetweenCorners: boolean
  /** Between two turns to the same side. */
  comesBack: boolean
  /** Whether its first and its last riser are where the part starts and ends: at an end of the stair, or beside a landing of a given size. */
  startsThere: boolean
  endsThere: boolean
}

const lengthOf = ({ from, to }: Part) => Math.max(0, to - from)

/** A length that has to be filled needs a step. */
const leastOf = (part: Part) => (part.startsThere && part.endsThere && lengthOf(part) > SAME ? 2 : 1)

/** The fewest risers for each flight, then the others where the steps stay longest. */
function shared(parts: readonly Part[], risers: number): number[] {
  const counts = parts.map(leastOf)
  for (let left = risers - counts.reduce((sum, count) => sum + count, 0); left > 0; left--) {
    const goings = parts.map((part, i) => lengthOf(part) / counts[i]!)
    const longest = Math.max(...goings)
    counts[goings.findIndex((going) => going > longest - SAME)]!++
  }
  return counts
}

/** Why landings of a given size cannot be where they are. */
function misplaced(given: readonly Landing[], length: number, turns: readonly Corner[], width: number): string | undefined {
  const named = ({ from, to }: Landing) => `son palier de ${metres(to - from)}, à ${metres(from)} de son départ,`
  for (const [i, landing] of given.entries()) {
    const { from, to } = landing
    if (to > length + SAME) return `${named(landing)} dépasse son arrivée de ${metres(to - length)}`
    if (from < (given[i - 1]?.to ?? 0) - SAME) return `${named(landing)} commence avant la fin du palier précédent`
    const isCut = turns.some((corner) => {
      const reach = turning(corner, width)
      return corner.at + reach > from + SAME && corner.at - reach < to - SAME && (corner.at - reach < from - SAME || corner.at + reach > to + SAME)
    })
    if (isCut) return `${named(landing)} ne contient qu'une partie d'un angle`
  }
  return undefined
}

/** Why the landings at the corners have no place before the first one or after the last one. */
function tooNear(corners: readonly Corner[], length: number, width: number): string | undefined {
  const check = (corner: Corner | undefined, gap: (corner: Corner) => number, ends: string) =>
    (corner && gap(corner) < reachOf(corner, width) - SAME
      ? `il n'y a que ${metres(gap(corner))} entre ${ends}, et le palier en demande ${metres(reachOf(corner, width))}` : undefined)
  return check(corners[0], ({ at }) => at, 'son départ et son premier angle') ?? check(corners.at(-1), ({ at }) => length - at, 'son dernier angle et son arrivée')
}

/** Where a stair has climbed some of its risers, as a distance along its centre line: in the middle of a landing when it is there. */
export function placeAfter({ flights }: Flights, climbed: number): number {
  let before = 0
  for (const [i, flight] of flights.entries()) {
    const within = climbed - before
    const next = flights[i + 1]
    if (!next || within <= flight.risers - 1) return flight.from + within * goingOf(flight)
    before += flight.risers
    if (within < flight.risers) return (flight.to + next.from) / 2
  }
  return 0
}

/** Whether a stair of another storey ends on this one: on its level, or on one of its floors when it has split levels. */
export function arrivesOn(project: Project, { storey, to }: Pick<Stair, 'storey' | 'to'>, { id, level }: Storey): boolean {
  if (storey === id) return false
  if (to.level === level) return true
  const end = heightOf(project, to)
  return end !== undefined && [{ level }, ...floorsOn(project, id)].some((floor) => Math.abs((heightOf(project, floor) ?? Infinity) - end) < SAME_FLOOR)
}

/** Whether a stair of another storey goes through this one without stopping: it starts under its floor and ends above it. */
export function passesStorey(project: Project, stair: Pick<Stair, 'storey' | 'from' | 'to'>, storey: Storey): boolean {
  if (stair.storey === storey.id || arrivesOn(project, stair, storey)) return false
  const [from, to, floor] = [stair.from, stair.to, { level: storey.level }].map((height) => heightOf(project, height))
  return from !== undefined && to !== undefined && floor !== undefined && from < floor && to > floor
}

const keptFloors = new WeakMap<Project, Map<Id, Slab[]>>()

/** The heights of the floors of a storey. Every stair is compared with them, so they are looked for once. */
function floorsOn(project: Project, storey: Id): Height[] {
  const floors = keptFloors.get(project) ?? groupBy(Object.values(project.elements).filter((element) => element.type === 'slab'), (slab) => slab.storey)
  keptFloors.set(project, floors)
  return (floors.get(storey) ?? []).map(({ top }) => top)
}

/** The railings that follow one of these stairs. */
export const railingsOf = (elements: readonly Element[], stairs: readonly Element[]): Railing[] =>
  elements.filter((element): element is Railing => element.type === 'railing' && stairs.some(({ id }) => id === element.stair))
