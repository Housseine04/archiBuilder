import type {
  Assembly, Element, Id, Layer, LayerRole, Opening, Param, Path, Point, Project, Settings, Slab, Value, Wall,
} from '../src/core/types'

export const known = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })
export const unknown: Value = { status: 'unknown' }

const height = { level: 'level' }
const settings: Settings = {
  north: unknown,
  location: null,
  areaRule: 'finished-faces',
  sheetFormat: null,
  scales: { plan: null, section: null, elevation: null },
  planCut: null,
  titleBlock: null,
  tolerance: { length: 0, ratio: 0, uncertain: 0, area: 0 },
}

export const layer = (role: LayerRole, thickness: number | Param): Layer => ({
  name: role,
  role,
  thickness: typeof thickness === 'number' ? known(thickness) : thickness,
})

/** An assembly made of one structure layer, or of the given layers from left to right. */
export const assembly = (id: Id, ...layers: Array<Layer | number>): Assembly => ({
  id,
  name: id,
  layers: layers.map((entry) => (typeof entry === 'number' ? layer('structure', entry) : entry)),
})

export const straight = (...points: Point[]): Path => ({ points })

export const wall = (id: Id, path: Path, of: Id, line: Wall['line'] = 'centre'): Wall => ({
  type: 'wall', id, storey: 'ground', path, assembly: of, line, base: height, top: height, external: true,
})

/** One wall from each point to the next, and back to the first. */
export const loop = (points: Point[], of: Id, line: Wall['line'] = 'centre', name = 'w'): Wall[] =>
  points.map((from, i) => wall(`${name}${i + 1}`, straight(from, points[(i + 1) % points.length]!), of, line))

export const opening = (id: Id, on: Id, position: Param, width: Param, more: Partial<Opening> = {}): Opening => ({
  type: 'opening', id, storey: 'ground', wall: on, kind: 'window', position, width,
  sill: known(0.9), height: known(1.2), ...more,
})

export const room = (id: Id, at: Point, use: 'interior' | 'terrace' = 'interior'): Element => ({
  type: 'room', id, storey: 'ground', at, use,
})

export const pillar = (id: Id, outline: Path): Element => ({
  type: 'pillar', id, storey: 'ground', outline, base: height, top: height,
})

export const railing = (id: Id, path: Path): Element => ({
  type: 'railing', id, storey: 'ground', path, base: height, height: unknown, style: 'bars',
})

export const slab = (id: Id, outline: Path, more: Partial<Slab> = {}): Slab => ({
  type: 'slab', id, storey: 'ground', outline, holes: [], assembly: 'floor', top: height, ...more,
})

/** An invented storey. Heights stay unknown: a plan does not need them. */
export function storey(
  assemblies: Assembly[],
  elements: Element[],
  more: { areaRule?: Settings['areaRule']; globals?: Project['globals'] } = {},
): Project {
  return {
    format: 1,
    id: 'invented',
    name: 'Invented building',
    settings: { ...settings, areaRule: more.areaRule === undefined ? settings.areaRule : more.areaRule },
    globals: more.globals ?? {},
    levels: { level: { id: 'level', name: 'Level', elevation: unknown } },
    storeys: { ground: { id: 'ground', name: 'Ground floor', order: 0, level: 'level' } },
    assemblies: Object.fromEntries(assemblies.map((entry) => [entry.id, entry])),
    finishes: {},
    elements: Object.fromEntries(elements.map((entry) => [entry.id, entry])),
    sheets: {},
    dimensions: {},
    sections: {},
    elevations: {},
    settled: {},
  }
}
