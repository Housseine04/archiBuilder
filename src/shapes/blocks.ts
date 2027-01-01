import { capital, elementName, quoted } from '../core/french'
import { shaftOf, type ShaftEnd } from '../core/shaft'
import type { Footing, Id, Lift, Pillar, Project, Roof, Slab } from '../core/types'
import { find } from '../core/values'
import type { Polygon } from '../plan'
import { polygonOf } from '../plan/rooms'
import { makeSloped } from './dormers'
import { SKIN } from './display'
import type { Block, Kit, Volume } from './kit'
import { flat, missingValues, partly, readingOf, shapeOf } from './reading'
import { isSloped } from './roofs'
import type { Piece, Shape } from './types'

const NO_SURFACE = "son contour n'entoure aucune surface"

/** A pillar, the shaft of a lift from its base to its top, or a footing: one upright block. */
export function makeBlock(project: Project, element: Pillar | Lift | Footing, kit: Kit): Shape {
  const read = readingOf(project)
  const top = read.height(element.top, 'le décalage de son haut')
  const low = element.type === 'footing'
    ? top - read.value(element.depth, 'sa profondeur')
    : read.height(element.base, 'le décalage de son bas')
  const polygon = polygonOf(element.outline, element.type === 'footing' ? element.holes ?? [] : [])
  const known = element.type === 'footing' ? top : low
  if (read.unknown.length > 0) {
    return (element.type === 'lift' && polygon && makeShaft(project, element, polygon, read.unknown, kit)) || flat(project, element, missingValues(read.unknown), polygon, known)
  }
  if (!polygon) return flat(project, element, NO_SURFACE, null, known)
  if (top - low < 1e-6) return flat(project, element, "son haut n'est pas au-dessus de son bas", polygon, known)
  const volume = kit.carve({ polygons: [polygon], low, high: top })
  const made = shapeOf(element, [volume && { role: 'body', finish: element.type === 'pillar' ? element.finish ?? null : null, ...volume }])
  if (element.type === 'footing' && element.extent) made.incomplete.push(`${capital(elementName(project, element))} continue peut-être plus loin : on ne sait pas où elle s'arrête.`)
  return made
}

/** The part of a shaft that is known while one of its ends is not. Null when it goes from no known level to another. */
function makeShaft(project: Project, lift: Lift, polygon: Polygon, unknown: string[], kit: Kit): Shape | null {
  const { low, high } = shaftOf(project, lift)
  const volume = low && high ? kit.carve({ polygons: [polygon], low: low.height, high: high.height }) : null
  if (!volume) return null
  const named = (end: ShaftEnd | undefined) => (end?.level === undefined ? undefined : `niveau ${quoted(find(project.levels, end.level)!.name)}`)
  const [from, to] = [named(low), named(high)]
  const shown = from && to ? `que du ${from} au ${to}` : from ? `qu'à partir du ${from}` : `que jusqu'au ${to}`
  return partly(project, lift, [{ role: 'body', finish: null, ...volume }], shown, unknown)
}

/** A floor or a roof, layer by layer from top to bottom. */
export function makeFloor(project: Project, element: Slab | Roof, kit: Kit): Shape {
  if (element.type === 'roof' && isSloped(element)) return makeSloped(project, element, kit)
  const read = readingOf(project)
  const top = read.height(element.top, 'le décalage de son dessus')
  const assembly = find(project.assemblies, element.assembly)
  const thicknesses = read.thicknesses(assembly)
  const polygon = polygonOf(element.outline, element.holes)
  if (read.unknown.length > 0) return flat(project, element, missingValues(read.unknown), polygon, top)
  if (!polygon) return flat(project, element, NO_SURFACE, null, top)
  let low = top
  return shapeOf(element, assembly!.layers.flatMap((layer, i): Array<Piece | null> => {
    const high = low
    low = high - thicknesses[i]!
    if (layer.role === 'cavity') return []
    const block = { polygons: [polygon], low, high }
    const made = (finish: Id | undefined, volume: Volume | null): Piece | null => volume && { role: 'layer', finish: finish ?? null, layer: layer.role, ...volume }
    if (element.edge === undefined) return [made(layer.material, kit.carve(block))]
    // A thin skin of the layer itself, so that the floor keeps its size and its edge is in line with the façade.
    const holes = polygon.holes.map((hole): Block => ({ ...block, polygons: [{ outer: hole.toReversed(), holes: [] }] }))
    const inside: Block = { ...block, polygons: [{ outer: polygon.outer, holes: [] }], wider: -SKIN }
    const edge = made(element.edge, kit.carve(block, [inside]))
    return [made(layer.material, kit.carve(inside, holes)), edge && { ...edge, behind: layer.material ?? null }]
  }))
}
