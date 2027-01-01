import { apply, emptyProject } from '../core'
import type { Command, ElevationView, Id, Project, Value } from '../core/types'
import { clean, find, known } from '../core/values'
import type { StartAnswers } from './types'

/** A new project, with everything that the architect said, or the reason in French. What was left for later stays unknown, and the core asks for it. */
export function startProject(id: Id, { name, storeys, assemblies, finishes, ...settings }: StartAnswers): Project | string {
  const commands: Command[] = [
    ...Object.entries(settings).map(([field, to]): Command => ({ do: 'settings', field: [field], to })),
    ...finishes.map((entry): Command => ({ do: 'add', to: 'finishes', entry: { ...entry } })),
    ...compositions(assemblies),
    ...floors(storeys),
    ...facades(settings.north).map((entry): Command => ({ do: 'add', to: 'elevations', entry: { ...entry } })),
  ]
  const result = apply(emptyProject(id, name), commands, 'architect')
  return result.ok ? result.project : result.reason
}

function compositions(assemblies: StartAnswers['assemblies']): Command[] {
  const count = new Map<string, number>()
  return assemblies.map(({ use, name, thickness }) => {
    const nth = (count.get(use) ?? 0) + 1
    count.set(use, nth)
    return { do: 'add', to: 'assemblies', entry: { id: nth === 1 ? use : `${use}-${nth}`, name, layers: [{ name, role: 'structure', thickness }] } }
  })
}

/** One level under each storey, and one where the building ends. */
function floors(storeys: StartAnswers['storeys']): Command[] {
  const last = storeys.at(-1)
  if (!last) return []
  const elevation = elevations(storeys)
  const level = (id: Id, name: string, order: number): Command => ({ do: 'add', to: 'levels', entry: { id, name, elevation: elevation(order) } })
  return [
    ...storeys.flatMap(({ name, order }): Command[] => [
      level(`level${order}`, name, order),
      { do: 'add', to: 'storeys', entry: { id: `storey${order}`, name, order, level: `level${order}` } },
    ]),
    level('roof', 'Toiture', last.order + 1),
  ]
}

/** Heights are added up from level 0.00, which is the floor of storey 0. Past an unknown height, nothing can be known. */
function elevations(storeys: StartAnswers['storeys']): (order: number) => Value {
  const heights = new Map(storeys.map(({ order, height }) => [order, known(height)]))
  return (order) => {
    let elevation = 0
    for (let below = Math.min(order, 0); below < Math.max(order, 0); below++) {
      const height = heights.get(below)
      if (height === undefined) return { status: 'unknown' }
      elevation += order > 0 ? height : -height
    }
    return { status: 'confirmed', value: clean(elevation), origin: { kind: 'architect' } }
  }
}

const SIDES = [
  { id: 'facade-bottom', towards: 90, from: 'du bas' },
  { id: 'facade-right', towards: 180, from: 'de la droite' },
  { id: 'facade-top', towards: 270, from: 'du haut' },
  { id: 'facade-left', towards: 0, from: 'de la gauche' },
]
/** Every eighth of a turn from the north, anticlockwise. */
const WINDS = ['nord', 'nord-ouest', 'ouest', 'sud-ouest', 'sud', 'sud-est', 'est', 'nord-est']

/** "Façade sud": a façade has the name of the side that it faces, which is opposite to where one looks. */
export const facadeFacing = (towards: number, north: number) => `Façade ${WINDS[((Math.round((towards + 180 - north) / 45) % 8) + 8) % 8]}`

/** The four façades, named by the north when it is known, and otherwise by the side of the plan that they are seen from. */
function facades(north: Value): ElevationView[] {
  const turn = known(north)
  return SIDES.map(({ id, towards, from }) => ({ id, towards, name: turn === undefined ? `Façade vue ${from} du plan` : facadeFacing(towards, turn) }))
}

/** The names of the first four façades for another north, where the architect gave no other name and no other direction. */
export function facadesRenamed({ settings, elevations }: Project, north: Value): Command[] {
  const after = facades(north)
  return facades(settings.north).flatMap(({ id, towards, name }, i): Command[] => {
    const [now, next] = [find(elevations, id), after[i]!.name]
    return now?.name === name && now.towards === towards && next !== name ? [{ do: 'set', in: 'elevations', id, field: ['name'], to: next }] : []
  })
}
