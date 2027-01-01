import { apply, emptyProject } from '../src/project'
import type { Command, Height, Path, Point, Project, SectionLine, Value } from '../src/project'
import { readGround, type Ground, type LandHeight, type LandMark, type Sea, type Side } from '../src/ground'

export const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })
export const unknown: Value = { status: 'unknown' }
export const noSea: Sea = { zero: unknown }

export const box = (left: number, bottom: number, right: number, top: number): Path =>
  ({ points: [[left, bottom], [right, bottom], [right, top], [left, top]] })
export const above = (height: number): LandHeight => ({ above: 'zero', value: given(height) })
export const point = (id: string, at: Point, height: LandHeight): LandMark => ({ id, name: id, kind: 'point', at, height })
export const flat = (id: string, outline: Path, height: number): LandMark => ({ id, name: id, kind: 'flat', outline, height: above(height) })
export const held = (thickness: number): Side => ({ hold: 'wall', thickness: given(thickness) })
export const sloped = (angle: number): Side => ({ hold: 'slope', angle: given(angle) })
export const open: Side = { hold: 'nothing' }

/** A plot of 40 m by 40 m around the origin. */
export const plot = (marks: LandMark[], digs: Ground['digs'] = []): Ground => ({ outline: box(-20, -20, 20, 20), marks, digs })

export const line = (from: Point, to: Point): SectionLine => ({ id: 'cut', name: 'Coupe', from, to })

export function build(commands: Command[]): Project {
  const result = apply(emptyProject('ground', 'Maison inventée'), commands, 'architect')
  if (!result.ok) throw new Error(result.reason)
  return result.project
}

const add = (to: string, entry: unknown) => ({ do: 'add', to, entry }) as Command
export const at = (level: string, offset = 0): Height => ({ level, offset: given(offset) })

/** Levels at −3,00, 0,00 and +3,00, walls of 0,30 m, floors and roofs of 0,20 m. */
export const levels: Command[] = [
  ...([['below', -3], ['zero', 0], ['top', 3]] as const).map(([id, height]) => add('levels', { id, name: id, elevation: given(height) })),
  add('storeys', { id: 'cellar', name: 'Sous-sol', order: -1, level: 'below' }),
  add('storeys', { id: 'ground', name: 'Rez-de-chaussée', order: 0, level: 'zero' }),
  ...([['walls', 0.3], ['floors', 0.2]] as const).map(([id, thickness]) =>
    add('assemblies', { id, name: id, layers: [{ name: 'Béton', role: 'structure', thickness: given(thickness) }] })),
]

/** Walls whose outside face is the given rectangle. */
export const walls = (id: string, storey: string, { points }: Path, base: Height, top: Height): Command[] => points.map((from, i) =>
  add('elements', { id: `${id}${i}`, type: 'wall', storey, path: { points: [from, points[(i + 1) % points.length]!] }, assembly: 'walls', line: 'right', external: true, base, top }))

export const slab = (id: string, storey: string, outline: Path, top: Height, type: 'slab' | 'roof' = 'slab'): Command =>
  add('elements', { id, type, storey, outline, holes: [], assembly: 'floors', top, ...(type === 'roof' && { slopes: {} }) })

/** 10 m by 8 m: a cellar from −3,20 to 0,00 and a ground floor up to +3,00. */
export const house = build([
  ...levels,
  ...walls('c', 'cellar', box(0, 0, 10, 8), at('below', -0.2), at('zero', -0.2)),
  slab('cf', 'cellar', box(0, 0, 10, 8), at('below')),
  ...walls('g', 'ground', box(0, 0, 10, 8), at('zero', -0.2), at('top')),
  slab('gf', 'ground', box(0, 0, 10, 8), at('zero')),
  slab('gr', 'ground', box(0, 0, 10, 8), at('top'), 'roof'),
])

export const nothing = emptyProject('ground', 'Terrain inventé')

export function terrainOf(ground: Ground, project = nothing, sea = noSea) {
  const { terrain, questions, problems } = readGround(project, ground, sea)
  if (!terrain || questions.length > 0 || problems.length > 0) throw new Error([...questions.map(({ text }) => text), ...problems].join('\n'))
  return terrain
}

export const areaOf = (polygons: ReadonlyArray<{ outer: Point[]; holes: Point[][] }>) =>
  polygons.reduce((sum, { outer, holes }) => sum + ringArea(outer) + holes.reduce((inner, hole) => inner + ringArea(hole), 0), 0)

const ringArea = (ring: readonly Point[]) =>
  ring.reduce((sum, [x, y], i) => sum + (x * ring[(i + 1) % ring.length]![1] - ring[(i + 1) % ring.length]![0] * y) / 2, 0)

interface Mesh {
  positions: Float32Array
  indices: Uint32Array
}

const cornersOf = ({ positions, indices }: Mesh) => Array.from({ length: indices.length / 3 }, (_, i) =>
  [0, 1, 2].map((k) => [0, 1, 2].map((axis) => positions[indices[i * 3 + k]! * 3 + axis]!) as [number, number, number]) as [[number, number, number], [number, number, number], [number, number, number]])

export const volumeOf = (mesh: Mesh) => cornersOf(mesh).reduce((sum, [[ax, ay, az], [bx, by, bz], [cx, cy, cz]]) =>
  sum + (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6, 0)

/** Every edge is walked once in each direction. */
export function isClosed({ indices }: Mesh): boolean {
  const edges = new Map<string, number>()
  for (let i = 0; i < indices.length; i += 3) for (let k = 0; k < 3; k++) {
    const [a, b] = [indices[i + k]!, indices[i + ((k + 1) % 3)]!]
    const [key, way] = a < b ? [`${a} ${b}`, 1] : [`${b} ${a}`, -1]
    edges.set(key, (edges.get(key) ?? 0) + way)
  }
  return [...edges.values()].every((sum) => sum === 0)
}

/** The area that the upright plane at `y` cuts in a volume. */
export const sliceOf = (mesh: Mesh, y: number) => Math.abs(cornersOf(mesh).reduce((sum, corners) => {
  const met = corners.flatMap(([ax, ay, az], k) => {
    const [bx, by, bz] = corners[(k + 1) % 3]!
    if (ay < y === by < y) return []
    const part = (y - ay) / (by - ay)
    return [{ isIn: ay < y, x: ax + (bx - ax) * part, z: az + (bz - az) * part }]
  })
  const [from, to] = [met.find(({ isIn }) => isIn), met.find(({ isIn }) => !isIn)]
  return from && to ? sum + (from.x * to.z - to.x * from.z) / 2 : sum
}, 0))
