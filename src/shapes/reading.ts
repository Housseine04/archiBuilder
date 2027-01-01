import { capital, elementName, list, quoted } from '../core/french'
import type { Assembly, Element, Height, Id, Param, Project } from '../core/types'
import { find, heightOf, resolve } from '../core/values'
import type { Polygon } from '../plan'
import type { Piece, Shape } from './types'

/** Reads the numbers that a volume needs, and keeps the names of those that are unknown. */
export interface Reading {
  /** `offset` names the distance to the level. NaN when the height is unknown. */
  height(height: Height, offset: string): number
  /** NaN when the value is unknown. */
  value(param: Param, name: string): number
  /** From the first layer to the last. */
  thicknesses(assembly: Assembly | undefined): number[]
  /** In French, such as "la hauteur du niveau « Toiture »". */
  readonly unknown: string[]
}

export function readingOf(project: Project): Reading {
  const unknown: string[] = []
  const missing = (name: string) => {
    unknown.push(name)
    return Number.NaN
  }
  const value = (param: Param, name: string): number => {
    const global = 'global' in param ? find(project.globals, param.global) : undefined
    return resolve(project, param) ?? missing(global ? `la valeur ${quoted(global.name)}` : name)
  }
  return {
    unknown,
    value,
    height(height, offset) {
      const level = heightOf(project, { level: height.level })
      if (level === undefined) return missing(`la hauteur du niveau ${quoted(find(project.levels, height.level)?.name ?? height.level)}`)
      return heightOf(project, height) ?? value(height.offset!, offset)
    },
    thicknesses: (assembly) => (assembly?.layers ?? []).map((layer) => value(layer.thickness, `l'épaisseur de la couche ${quoted(layer.name)}`)),
  }
}

export const missingValues = (unknown: string[]) => `il manque ${list(unknown)}`

export const shapeOf = ({ id, type, storey }: Element, pieces: Array<Piece | null>): Shape =>
  ({ id, type, storey, pieces: pieces.filter((piece) => piece !== null), incomplete: [] })

/** An element without volume, with the reason and what can still be drawn: its flat outline. `z` is NaN when it is unknown. */
export function flat(project: Project, element: Element, reason: string, polygon: Polygon | null, z: number): Shape {
  return {
    ...shapeOf(element, []),
    ...(polygon && { outline: { polygon, z: Number.isNaN(z) ? null : z } }),
    incomplete: [`${capital(elementName(project, element))} n'a pas encore de volume : ${reason}.`],
  }
}

/** An element of which only a part is known. `shown` follows "n'est montré", such as "que par ses marches". */
export const partly = (project: Project, element: Element, pieces: Piece[], shown: string, unknown: string[]): Shape => ({
  ...shapeOf(element, pieces), incomplete: [`${capital(elementName(project, element))} n'est montré ${shown} : ${missingValues(unknown)}.`],
})

/** What an element with glass looks like: its finish goes to the glass when it looks like glass, else to what holds it. */
export interface Looks {
  opaque: Id | null
  glass: Id | null
}

export function looksOf(project: Project, id: Id | undefined): Looks {
  if (id === undefined) return { opaque: null, glass: null }
  return find(project.finishes, id)?.pattern === 'glass' ? { opaque: null, glass: id } : { opaque: id, glass: null }
}
