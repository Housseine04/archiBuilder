import { capital, elementName, list } from '../core/french'
import { memo } from '../core/memo'
import type { Project, Roof } from '../core/types'
import { find, heightOf } from '../core/values'
import { polygonOf } from '../plan/rooms'
import type { Volume } from '../shapes/kit'
import { flat, looksOf, missingValues, shapeOf } from '../shapes/reading'
import type { Piece, Shape } from '../shapes/types'
import { buildRoof } from './build'
import { glazing } from './glazing'
import { readRoof } from './read'
import type { Answer, BuiltRoof } from './types'

/** A sloped roof as it is built, and why some of its openings are not. */
export interface ProjectRoof extends BuiltRoof {
  /** In French, one sentence each. */
  incomplete: string[]
}

const kept = memo<Roof, Answer<ProjectRoof>>()

/** Made again only when one of its values changed. */
export function roofOf(project: Project, roof: Roof): Answer<ProjectRoof> {
  return kept(roof, [project.levels, project.globals, find(project.assemblies, roof.assembly)], () => {
    const read = readRoof(project, roof)
    if (!read.ok) return read
    const built = buildRoof(read.made.form)
    if (!built.ok) return built
    const { waiting } = read.made
    const { left } = built.made
    const name = capital(elementName(project, roof))
    return {
      ok: true, made: {
        ...built.made, incomplete: [
          ...(waiting.length > 0 ? [`${name} n'est pas encore percé partout : ${missingValues(waiting)}.`] : []),
          ...(left.length > 0 ? [`${name} n'est pas percé partout : ${list(left)}.`] : []),
        ],
      },
    }
  })
}

/** The volumes of a sloped roof: its layers, then those of its openings. */
export function makeRoof(project: Project, roof: Roof): Shape {
  const answer = roofOf(project, roof)
  if (!answer.ok) return flat(project, roof, answer.reason, polygonOf(roof.outline, roof.holes), heightOf(project, roof.top) ?? Number.NaN)
  const { layers, windows, dormers, incomplete } = answer.made
  const assembly = find(project.assemblies, roof.assembly)!
  const layered = (volumes: readonly Volume[]) => volumes.flatMap((volume, i): Piece[] => {
    const { role, material } = assembly.layers[i]!
    return role === 'cavity' ? [] : [{ role: 'layer', finish: material ?? null, layer: role, ...volume }]
  })
  const finishOf = (id: string) => roof.openings?.find((opening) => opening.id === id)?.finish
  return {
    ...shapeOf(roof, [
      ...layered(layers),
      ...dormers.flatMap(({ id, layers: own, front, cheeks }): Piece[] =>
        [...layered(own), ...[front, cheeks].map((volume): Piece => ({ role: 'body', finish: finishOf(id) ?? null, ...volume }))]),
      ...windows.flatMap((hole): Piece[] => {
        const looks = looksOf(project, finishOf(hole.id))
        const { frame, glass } = glazing(hole)
        return [{ role: 'frame', finish: looks.opaque, ...frame }, { role: 'glass', finish: looks.glass, ...glass }]
      }),
    ]),
    incomplete,
  }
}
