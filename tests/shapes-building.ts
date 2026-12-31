import { emptyProject } from '../src/core'
import type { Command, Height, Id, Opening, Path, Point, Project, Value } from '../src/core'
import type { Piece, Shape } from '../src/shapes/types'
import { createShaper } from '../src/shapes'
import { add, after, given } from './core-sample'

/** An invented storey, 3.00 m high, on which each test puts what it measures. */

export const at = (level: Id, offset?: number | Value): Height =>
  offset === undefined ? { level } : { level, offset: typeof offset === 'number' ? given(offset) : offset }
export const path = (...points: Point[]): Path => ({ points })
export const box = (left: number, bottom: number, right: number, top: number): Path => path([left, bottom], [right, bottom], [right, top], [left, top])

const layer = (name: string, role: string, thickness: number, material?: Id) => ({ name, role, thickness: given(thickness), ...(material && { material }) })

const START: Command[] = [
  add('levels', { id: 'floor', name: 'RDC', elevation: given(0) }),
  add('levels', { id: 'above', name: 'R+1', elevation: given(3) }),
  add('storeys', { id: 'ground', name: 'RDC', order: 0, level: 'floor' }),
  add('storeys', { id: 'first', name: 'R+1', order: 1, level: 'above' }),
  ...([['brick', 'brick'], ['render', 'render'], ['plaster', 'plain'], ['oak', 'wood'], ['steel', 'metal'], ['glass', 'glass']] as const)
    .map(([id, pattern]) => add('finishes', { id, name: id, pattern, colour: '#cccccc' })),
  add('assemblies', { id: 'plain', name: 'Mur de 20', layers: [layer('Béton', 'structure', 0.2)] }),
  // From inside to outside: 0.02 + 0.18 + 0.12 + 0.03 + 0.10 = 0.45 m.
  add('assemblies', {
    id: 'facade', name: 'Façade', layers: [
      layer('Enduit', 'finish', 0.02, 'plaster'), layer('Bloc', 'structure', 0.18), layer('Isolant', 'insulation', 0.12),
      layer("Lame d'air", 'cavity', 0.03), layer('Parement', 'finish', 0.1, 'brick'),
    ],
  }),
  add('assemblies', { id: 'deck', name: 'Plancher', layers: [layer('Parquet', 'finish', 0.02, 'oak'), layer('Béton', 'structure', 0.18)] }),
]

export const wall = (id: Id, line: Path, own: Record<string, unknown> = {}): Command => add('elements', {
  id, type: 'wall', storey: 'ground', name: id, path: line, assembly: 'plain', line: 'centre', external: false, base: at('floor'), top: at('above'), ...own,
})

export const opening = (id: Id, on: Id, kind: Opening['kind'], [position, width, sill, height]: [number, number, number, number], own: Record<string, unknown> = {}): Command =>
  add('elements', {
    id, type: 'opening', storey: 'ground', name: id, wall: on, kind,
    position: given(position), width: given(width), sill: given(sill), height: given(height), ...own,
  })

export const element = (type: string, id: Id, own: Record<string, unknown>): Command => add('elements', { id, type, storey: 'ground', name: id, ...own })

export const project = (...commands: Command[]): Project => after(emptyProject('sample', "Bâtiment d'essai"), [...START, ...commands])

/** The shapes of a small building. */
export async function shapesOf(...commands: Command[]): Promise<ReadonlyMap<Id, Shape>> {
  const shaper = await createShaper()
  shaper.update(project(...commands))
  return shaper.all()
}

type Solid = Pick<Piece, 'positions' | 'indices'>
type Spot = [x: number, y: number, z: number]

function trianglesOf({ positions, indices }: Solid): Array<[Spot, Spot, Spot]> {
  const spot = (i: number): Spot => [positions[3 * i]!, positions[3 * i + 1]!, positions[3 * i + 2]!]
  return Array.from({ length: indices.length / 3 }, (_, i) => [spot(indices[3 * i]!), spot(indices[3 * i + 1]!), spot(indices[3 * i + 2]!)])
}

/** In cubic metres. Positive when the triangles turn anticlockwise seen from outside. */
export const volume = (...solids: Solid[]): number => solids.flatMap(trianglesOf).reduce((total, [a, b, c]) => total + (
  a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6, 0)

export const triangles = (...solids: Solid[]): number => solids.reduce((total, { indices }) => total + indices.length / 3, 0)

/** Whether every edge belongs to exactly two triangles, that run along it in opposite directions. */
export function isClosed({ indices }: Solid): boolean {
  const edges = new Set<string>()
  for (let i = 0; i < indices.length; i += 3) {
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
      const edge = `${indices[i + a]} ${indices[i + b]}`
      if (edges.has(edge)) return false
      edges.add(edge)
    }
  }
  return edges.size > 0 && [...edges].every((edge) => edges.has(edge.split(' ').reverse().join(' ')))
}

/** The smallest and the largest coordinates, to a tenth of a millimetre. */
export function extent(...solids: Solid[]): { x: [number, number]; y: [number, number]; z: [number, number] } {
  const spots = solids.flatMap(trianglesOf).flat()
  const range = (axis: 0 | 1 | 2): [number, number] => {
    const values = spots.map((spot) => spot[axis])
    return [Math.min(...values), Math.max(...values)].map((value) => Math.round(value * 1e4) / 1e4 + 0) as [number, number]
  }
  return { x: range(0), y: range(1), z: range(2) }
}

/** The height on which someone would stand at a place, or undefined where there is nothing. */
export function topAt(solid: Solid, [x, y]: Point): number | undefined {
  const heights = trianglesOf(solid).flatMap(([a, b, c]) => {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if (area < 1e-9) return []
    const v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area
    const w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area
    return v < 0 || w < 0 || v + w > 1 ? [] : [a[2] + v * (b[2] - a[2]) + w * (c[2] - a[2])]
  })
  return heights.length === 0 ? undefined : Math.max(...heights)
}

export const pieces = (shape: Shape | undefined, role: Piece['role']): Piece[] => (shape?.pieces ?? []).filter((piece) => piece.role === role)
