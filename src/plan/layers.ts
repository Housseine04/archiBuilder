import type { Assembly, Id, Layer, Project, Wall } from '../core/types'
import { find, resolve } from '../core/values'
import { layersOf, merge, outlineOf, type Body, type Piece } from './body'
import { causeOf, type Missing } from './missing'
import type { Polygon } from './polygon'

/** What a wall is made of between two heights. */
export interface Part {
  outline: Polygon
  layers: { layer: Layer; polygon: Polygon }[]
  /** The faces and the limits between the layers, from left to right of the path: distances to the left of it. */
  offsets: readonly number[]
}

export function partOf(project: Project, assembly: Id, body: Body, pieces: Piece[]): Part {
  const { offsets } = body
  const cut = pieces.map((piece) => layersOf(piece, offsets))
  const layers = find(project.assemblies, assembly)!.layers.flatMap((layer, k) => {
    const polygon = merge(cut.flatMap((polygons) => polygons[k] ?? []))
    return polygon ? [{ layer, polygon }] : []
  })
  return { outline: outlineOf(pieces), layers, offsets }
}

export function thicknesses(project: Project, id: Id): { assembly: Assembly; values: number[] } | { missing: Missing[] } {
  const assembly = find(project.assemblies, id)
  if (!assembly) return { missing: [{ in: 'assemblies', id }] }
  const missing: Missing[] = []
  const values = assembly.layers.map((layer, i) => {
    const where: Missing = { in: 'assemblies', id, field: ['layers', i, 'thickness'] }
    const value = resolve(project, layer.thickness)
    if (value !== undefined && value >= 0) return value
    missing.push(value === undefined ? causeOf(project, layer.thickness, where) : where)
    return Number.NaN
  })
  if (missing.length > 0) return { missing }
  if (!values.some((value) => value > 0)) return { missing: [{ in: 'assemblies', id, field: ['layers'] }] }
  return { assembly, values }
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)

/** The sum of the layers. Undefined as long as one of them is unknown. */
export function assemblyThickness(project: Project, assemblyId: Id): number | undefined {
  const found = thicknesses(project, assemblyId)
  return 'values' in found ? sum(found.values) : undefined
}

/** The faces and the limits between the layers, when one line of the wall is this far to the left of its path. */
export function offsetsOf(line: Wall['line'], at: number, values: readonly number[]): number[] {
  const total = sum(values)
  const offsets = [line === 'left' ? at : line === 'right' ? at + total : at + total / 2]
  for (const value of values) offsets.push(offsets.at(-1)! - value)
  return offsets
}
