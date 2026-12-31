import type { Footing, Lift, Pillar, Project, Roof, Slab } from '../core/types'
import { find } from '../core/values'
import { polygonOf } from '../plan/rooms'
import type { Kit } from './kit'
import { flat, missingValues, readingOf, shapeOf } from './reading'
import type { Shape } from './types'

const NO_SURFACE = "son contour n'entoure aucune surface"

/** A pillar, the shaft of a lift from its base to its top, or a footing: one upright block. */
export function makeBlock(project: Project, element: Pillar | Lift | Footing, kit: Kit): Shape {
  const read = readingOf(project)
  const top = read.height(element.top, 'le décalage de son haut')
  const low = element.type === 'footing'
    ? top - read.value(element.depth, 'sa profondeur')
    : read.height(element.base, 'le décalage de son bas')
  const polygon = polygonOf(element.outline)
  const known = element.type === 'footing' ? top : low
  if (read.unknown.length > 0) return flat(project, element, missingValues(read.unknown), polygon, known)
  if (!polygon) return flat(project, element, NO_SURFACE, null, known)
  if (top - low < 1e-6) return flat(project, element, "son haut n'est pas au-dessus de son bas", polygon, known)
  const volume = kit.carve({ polygons: [polygon], low, high: top })
  return shapeOf(element, [volume && { role: 'body', finish: element.type === 'pillar' ? element.finish ?? null : null, ...volume }])
}

/** A floor or a flat roof, layer by layer from top to bottom. */
export function makeFloor(project: Project, element: Slab | Roof, kit: Kit): Shape {
  const read = readingOf(project)
  const top = read.height(element.top, 'le décalage de son dessus')
  const assembly = find(project.assemblies, element.assembly)
  const thicknesses = read.thicknesses(assembly)
  const polygon = polygonOf(element.outline, element.holes)
  if (element.type === 'roof' && Object.keys(element.slopes).length > 0) {
    return flat(project, element, 'les toits en pente ne sont pas encore dessinés en 3D', polygon, top)
  }
  if (read.unknown.length > 0) return flat(project, element, missingValues(read.unknown), polygon, top)
  if (!polygon) return flat(project, element, NO_SURFACE, null, top)
  let low = top
  return shapeOf(element, assembly!.layers.map((layer, i) => {
    const high = low
    low = high - thicknesses[i]!
    const volume = layer.role === 'cavity' ? null : kit.carve({ polygons: [polygon], low, high })
    return volume && { role: 'layer', finish: layer.material ?? null, layer: layer.role, ...volume }
  }))
}
