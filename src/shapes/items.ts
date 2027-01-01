import { quoted } from '../core/french'
import type { Item, Point, Project } from '../core/types'
import { floorUnder } from '../core/solids'
import { find } from '../core/values'
import { isPerson, modelOf, sizeOf, type LibraryPiece, type Model } from '../library'
import { flat, missingValues, readingOf, shapeOf } from './reading'
import type { Shape } from './types'

/** The same chair stands in many places: each variant of a model is built once. */
const built = new Map<string, LibraryPiece[]>()

function piecesOf(model: Model, variant: string | undefined): LibraryPiece[] {
  const key = `${model.id}/${variant ?? ''}`
  const pieces = built.get(key) ?? model.build(variant)
  built.set(key, pieces)
  return pieces
}

/** A library item, turned, resized and placed on the floor of its storey. */
export function makeItem(project: Project, item: Item): Shape {
  const model = modelOf(item.model)
  if (!model) return flat(project, item, `le modèle ${quoted(item.model)} n'existe pas dans la bibliothèque`, null, Number.NaN)
  const read = readingOf(project)
  const floor = floorUnder(project, item) ?? read.height({ level: find(project.storeys, item.storey)!.level }, '')
  const angle = (item.rotation * Math.PI) / 180
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const [wide, deep, tall] = item.scale ?? [1, 1, 1]
  const place = (x: number, y: number): Point => {
    const [a, b] = [x * wide, y * deep]
    return [item.at[0] + a * cos - b * sin, item.at[1] + a * sin + b * cos]
  }
  if (read.unknown.length > 0) {
    const [width, depth] = sizeOf(model, item.variant)
    const outer = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => place((x! * width) / 2, (y! * depth) / 2))
    return flat(project, item, missingValues(read.unknown), { outer, holes: [] }, floor)
  }
  const shape = shapeOf(item, piecesOf(model, item.variant).map(({ positions: own, indices, colour, tint }) => {
    const positions = new Float32Array(own.length)
    for (let i = 0; i < own.length; i += 3) {
      const [x, y] = place(own[i]!, own[i + 1]!)
      positions.set([x, y, floor + own[i + 2]! * tall], i)
    }
    // A copy, because the receiver may take the memory of a shape for itself.
    return { role: 'furniture', finish: null, colour: tint && item.colour !== undefined ? item.colour : colour, positions, indices: indices.slice() }
  }))
  return isPerson(model.id) ? { ...shape, isPerson: true } : shape
}
