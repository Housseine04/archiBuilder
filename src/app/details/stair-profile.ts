import { lengthOf } from '../../core/geometry'
import { cornersOf, flightsOf, goingOf } from '../../core/stairs'
import type { Point, Project, Stair } from '../../core/types'
import { clean, heightOf, resolve } from '../../core/values'
import { spread } from './sketch'

/** What is drawn while a size is not known, in parts of the length of the stair: its height, and a landing. */
const SHOWN = { height: 0.55, landing: 0.12 }

export interface Landing {
  from: number
  to: number
  isPlaceOpen: boolean
  isLengthOpen: boolean
}

/** A stair unrolled along its centre line, in metres from its first riser and from the floor where it starts. */
export interface StairProfile {
  length: number
  rise: number
  isRiseOpen: boolean
  /** The line of the steps. Null while it cannot be worked out. */
  steps: Point[] | null
  flights: Array<{ from: number; to: number; risers: number; low: number; high: number }>
  /** The length of a step, where the steps are known. */
  going: number | null
  /** Those that are given, in the order of the stair. */
  landings: Landing[]
  /** Where the centre line turns. */
  corners: number[]
  /** Why its steps cannot be made, in the words of the core. */
  reason: string | null
}

export function stairProfile(project: Project, stair: Stair): StairProfile {
  const length = lengthOf(stair.path)
  const [from, to, risers] = [heightOf(project, stair.from), heightOf(project, stair.to), resolve(project, stair.risers)]
  const known = from === undefined || to === undefined ? undefined : clean(to - from)
  const isRiseOpen = known === undefined || known <= 0
  const rise = isRiseOpen ? length * SHOWN.height : known
  const given = (stair.landings ?? []).map(({ at, length }) => ({ at: resolve(project, at), long: resolve(project, length) }))
  const places = spread(given.map(({ at }) => at), [0, length])
  const landings = given.map(({ at, long }, i): Landing => ({
    from: places[i]!, to: places[i]! + (long ?? length * SHOWN.landing), isPlaceOpen: at === undefined, isLengthOpen: long === undefined,
  })).sort((a, b) => a.from - b.from)
  const corners = cornersOf(stair.path).map(({ at }) => at)

  const found = flightsOf(project, stair)
  if (!found || 'reason' in found || risers === undefined) {
    return { length, rise, isRiseOpen, steps: null, flights: [], going: null, landings, corners, reason: found && 'reason' in found ? found.reason : null }
  }
  const riser = rise / risers
  let climbed = 0
  const flights = found.flights.map((flight) => {
    const low = climbed * riser
    climbed += flight.risers
    return { from: flight.from, to: flight.to, risers: flight.risers, low, high: climbed * riser }
  })
  const steps = found.flights.flatMap((flight, i): Point[] => Array.from({ length: flight.risers }, (_, k): Point[] => {
    const at = flight.from + k * goingOf(flight)
    return [[at, flights[i]!.low + k * riser], [at, flights[i]!.low + (k + 1) * riser]]
  }).flat())
  return { length, rise, isRiseOpen, steps, flights, going: found.going, landings, corners, reason: null }
}
