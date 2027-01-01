import { capital, elementName, metres } from '../core/french'
import { lazy, memo } from '../core/memo'
import { flightsOf, goingOf, type Flights } from '../core/stairs'
import type { Id, Point, Project, Stair, Warning } from '../core/types'
import { byId, find, heightOf } from '../core/values'
import { pathLength, pointAt } from '../plan'
import { contains } from '../plan/polygon'
import { heightAt } from '../roofs'
import { roofsOver } from '../shapes/roofs'
import { platesOf } from '../shapes/storeys'
import { EYE_HEIGHT, VISITOR } from './constants'

/** What a visitor who stands needs. It says nothing of what is comfortable, nor of what a rule asks. */
const STANDING = EYE_HEIGHT + VISITOR.head
/** How far inside its edges a step is looked at, in metres. */
const INSIDE = 0.001

interface Cover {
  id: Id
  /** The height of its underside at a place, or null where it is not. */
  under(at: Point): number | null
  /** That of its top. Infinity for a sloped roof. */
  top: number
}

const kept = memo<Stair, Warning[]>()

/** The stairs on which one cannot stand everywhere: a roof or a floor is too near above the middle of their steps. */
export function lowStairs(project: Project): Warning[] {
  const { elements, levels, globals, assemblies, storeys } = project
  const all = Object.values(elements)
  const stairs = all.filter((element) => element.type === 'stair').sort(byId)
  if (stairs.length === 0) return []
  const inputs = [levels, globals, assemblies, storeys, ...all.filter(({ type }) => type === 'slab' || type === 'roof')]
  const covers = lazy(() => coversOf(project))
  return stairs.flatMap((stair) => kept(stair, inputs, () => warningOf(project, stair, covers())))
}

function warningOf(project: Project, stair: Stair, covers: readonly Cover[]): Warning[] {
  const [least] = gapsOver(project, stair, covers).sort((a, b) => a.room - b.room)
  if (!least || least.room >= STANDING) return []
  return [{
    id: `low:${stair.id}`, concerns: [stair.id, least.cover.id],
    text: `${capital(elementName(project, stair))} n'a que ${metres(Math.round(least.room * 100) / 100)} de hauteur libre au-dessus de sa marche ${least.step}, sous ${elementName(project, find(project.elements, least.cover.id)!)} : on n'y passe pas debout.`,
  }]
}

const coversOf = (project: Project): Cover[] => [
  ...roofsOver(project).map(({ id, ceiling }): Cover => ({ id, under: (at) => heightAt(ceiling, at), top: Infinity })),
  ...platesOf(project).map(({ id, polygon, low, high }): Cover => ({ id, under: (at) => (contains(polygon, at) ? low : null), top: high })),
]

interface Gap {
  cover: Cover
  /** Counted from the first one. */
  step: number
  room: number
}

/** What is free over each step, under each thing that covers it. Something else is said of a stair that goes through a floor. */
function gapsOver(project: Project, stair: Stair, covers: readonly Cover[]): Gap[] {
  const [low, high, flights] = [heightOf(project, stair.from), heightOf(project, stair.to), flightsOf(project, stair)]
  if (low === undefined || high === undefined || high <= low || !flights || 'reason' in flights) return []
  const steps = stepsOf(flights, pathLength(stair.path))
  const places = steps.flatMap(({ from, to }, i) => [from + INSIDE, (from + to) / 2, to - INSIDE].map((along) =>
    ({ step: i + 1, at: pointAt(stair.path, along).at, height: low + ((high - low) * (i + 1)) / (steps.length + 1) })))
  return covers.flatMap((cover) => {
    const over = places.flatMap(({ step, at, height }): Gap[] => {
      const under = cover.top > height ? cover.under(at) : null
      return under === null ? [] : [{ cover, step, room: Math.max(0, under - height) }]
    })
    return cover.top < Infinity && over.some(({ room }) => room === 0) ? [] : over
  })
}

/** Where each step is along the stair, the landings included. The last riser leads to the floor. */
function stepsOf({ flights }: Flights, length: number): { from: number; to: number }[] {
  return flights.flatMap((flight, i) => {
    const going = goingOf(flight)
    const treads = Array.from({ length: flight.risers - 1 }, (_, k) => ({ from: flight.from + k * going, to: flight.from + (k + 1) * going }))
    const next = flights[i + 1]
    return next ? [...treads, { from: flight.to, to: Math.min(length, next.from) }] : treads
  })
}
