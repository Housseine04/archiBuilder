import { flatten } from '../../core/path'
import type { Id, Point, Project, Roof } from '../../core/types'
import { find, heightOf, layersOf } from '../../core/values'
import { middleOf, nearest, nearestOn } from '../../edit/plane'
import { contains } from '../../plan/polygon'
import { polygonOf } from '../../plan/rooms'
import { heightsAlong, type BuiltRoof, type Spot, type Surface } from '../../roofs'
import { buildRoof } from '../../roofs/build'
import { between } from '../../roofs/solid'
import type { Volume } from '../../shapes/types'
import type { DormerWindow } from '../../shapes/dormers'
import { coverOf } from '../../shapes/roofs'
import type { RoofNow } from './built'

/** One flat piece of the picture of a roof, with its points anticlockwise as it is seen. */
export interface Face {
  points: Spot[]
  /** Whether a line is drawn from each point to the next one: not where the same surface goes on. */
  lines: boolean[]
  normal: Spot
  looks: 'roof' | 'wall' | 'glass'
  /** The side from which it rises, or the opening that it belongs to. */
  of: number | Id | null
}

interface Ring {
  points: readonly Point[]
  sides: readonly number[]
}

/** How much of the walls is shown under the roof, as a part of its size in plan. Nothing is said of their height. */
const WALLS = 0.16
/** Under this angle, in degrees, two faces are one curved surface. */
const SMOOTH = 14
const EVEN = Math.cos((SMOOTH * Math.PI) / 180)
/** How far something in front of a wall stands out of it in the picture, in metres. */
const OUT = 0.002

/** Everything that the picture of a roof shows: its volume, the top of its walls, its windows and its dormers. */
export function facesOf(project: Project, roof: Roof, now: RoofNow): Face[] {
  if (now.is === 'waiting') return []
  return now.is === 'built' ? builtFaces(now.made, now.panes) : flatFaces(project, roof)
}

export function builtFaces(made: BuiltRoof, panes: readonly DormerWindow[] = []): Face[] {
  const { form, surfaces } = made
  const depth = form.layers.reduce((sum, one) => sum + one, 0)
  // Its layers together: the limits between them are not seen.
  const whole = buildRoof({ ...form, layers: [depth] })
  const sideAt = (point: Point) => surfaces[0]!.find(({ polygon }) => contains(polygon, point))?.sides[0] ?? null
  return [
    ...(whole.ok ? whole.made.layers : made.layers).flatMap((volume) => facesIn(volume, 'roof', sideAt)),
    ...made.dormers.flatMap(({ id, layers, front, cheeks }) =>
      [...layers.flatMap((volume) => facesIn(volume, 'roof', () => id)), ...[front, cheeks].flatMap((volume) => facesIn(volume, 'wall', () => id))]),
    ...made.windows.map(({ id, outside }) => plate([...outside], 'glass', id)),
    ...panes.map(({ dormer: { id, face }, hole: { from, to, low, high } }) => plate(paneOn(face[0]!, face[1]!, [from, to], [low, high]), 'glass', id)),
    ...wallsOf(form.rings, coverOf(made), form.top),
  ]
}

function flatFaces(project: Project, roof: Roof): Face[] {
  const polygon = polygonOf(roof.outline, roof.holes)
  if (!polygon) return []
  const edges = [roof.outline, ...roof.holes].flatMap((path) => path.points.map((_, i) => ({ path, i }))).flatMap(({ path, i }, side) => {
    const points = flatten({ points: [path.points[i]!, path.points[(i + 1) % path.points.length]!], bulges: { 0: path.bulges?.[i] ?? 0 } }, false)
    return points.slice(1).map((to, k) => ({ side, from: points[k]!, to }))
  })
  const sideOf = (at: Point) => nearest(edges, Infinity, ({ from, to }) => nearestOn(at, from, to).gap)!.side
  const rings = [polygon.outer, ...polygon.holes].map((points) => ({ points, sides: points.map((from, i) => sideOf(middleOf(from, points[(i + 1) % points.length]!))) }))
  const layers = layersOf(project, find(project.assemblies, roof.assembly)).map(({ thickness }) => thickness ?? 0)
  return slabFaces(rings, heightOf(project, roof.top) ?? 0, layers.reduce((sum, one) => sum + one, 0))
}

/** A flat roof. The outline runs anticlockwise, its holes clockwise. */
export function slabFaces(rings: readonly Ring[], top: number, depth: number): Face[] {
  const [outer, ...holes] = rings.map(({ points }) => [...points])
  const at = (level: number): Surface => [{ sides: [], run: 0, slope: 0, rise: [0, 0], level, polygon: { outer: outer!, holes } }]
  return [...facesIn(between(at(top), at(top - depth)), 'roof', () => null), ...wallsOf(rings, at(top - depth), top)]
}

const paneOn = (a: Spot, b: Spot, [from, to]: readonly [number, number], [low, high]: readonly [number, number]): Spot[] => {
  const width = Math.hypot(b[0] - a[0], b[1] - a[1])
  const along: Point = [(b[0] - a[0]) / width, (b[1] - a[1]) / width]
  const at = (place: number, height: number): Spot => [a[0] + along[0] * place + along[1] * OUT, a[1] + along[1] * place - along[0] * OUT, height]
  return [at(from, low), at(to, low), at(to, high), at(from, high)]
}

const plate = (points: Spot[], looks: Face['looks'], of: Face['of']): Face => ({ points, lines: points.map(() => true), normal: normalOf(points), looks, of })

/** The walls under the edge of a roof. Nothing is drawn where they go on downwards. */
function wallsOf(rings: readonly Ring[], under: Surface, top: number): Face[] {
  const all = rings.flatMap(({ points }) => points)
  const foot = top - WALLS * Math.max(...[0, 1].map((axis) => Math.max(...all.map((point) => point[axis]!)) - Math.min(...all.map((point) => point[axis]!))))
  return rings.flatMap(({ points, sides }) => points.flatMap((from, i): Face[] => {
    const to = points[(i + 1) % points.length]!
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    const at = (place: number, height: number): Spot => [from[0] + ((to[0] - from[0]) * place) / length, from[1] + ((to[1] - from[1]) * place) / length, height]
    const normal: Spot = [(to[1] - from[1]) / length, (from[0] - to[0]) / length, 0]
    const isCorner = (k: number) => sides.at(k - 1) !== sides[k % sides.length]
    const stretches = heightsAlong(under, from, to)
    return stretches.map(({ from: start, to: end, low, high }, k) => ({
      points: [at(start, foot), at(end, foot), at(end, high), at(start, low)],
      lines: [false, k === stretches.length - 1 && isCorner(i + 1), true, k === 0 && isCorner(i)],
      normal, looks: 'wall', of: sides[i]!,
    }))
  }))
}

/** The triangles of a volume, with a line where two of them that touch turn. */
function facesIn({ positions, indices }: Volume, looks: Face['looks'], ofTop: (at: Point) => Face['of']): Face[] {
  const spot = (i: number): Spot => [positions[3 * i]!, positions[3 * i + 1]!, positions[3 * i + 2]!]
  const triangles = Array.from({ length: indices.length / 3 }, (_, i) => [indices[3 * i]!, indices[3 * i + 1]!, indices[3 * i + 2]!] as const).flatMap((corners) => {
    const points = corners.map(spot)
    const normal = normalOf(points)
    if (Number.isNaN(normal[0])) return []
    const [x, y] = [0, 1].map((axis) => points.reduce((sum, point) => sum + point[axis]!, 0) / 3) as [number, number]
    return [{ corners, points, normal, of: normal[2] > 1e-6 || looks === 'wall' ? ofTop([x, y]) : null }]
  })
  const beside = new Map(triangles.flatMap((own) => own.corners.map((from, i) => [`${from} ${own.corners[(i + 1) % 3]!}`, own] as const)))
  return triangles.map(({ corners, points, normal, of }) => ({
    points, normal, of, looks,
    lines: corners.map((from, i) => {
      const other = beside.get(`${corners[(i + 1) % 3]!} ${from}`)
      return !other || other.of !== of || dot(other.normal, normal) < EVEN
    }),
  }))
}

export const dot = (a: Spot, b: Spot) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** Of length 1, towards those who see the points turn anticlockwise. NaN when they enclose nothing. */
function normalOf(points: readonly Spot[]): Spot {
  const normal: [number, number, number] = [0, 0, 0]
  for (const [i, a] of points.entries()) {
    const b = points[(i + 1) % points.length]!
    normal[0] += (a[1] - b[1]) * (a[2] + b[2])
    normal[1] += (a[2] - b[2]) * (a[0] + b[0])
    normal[2] += (a[0] - b[0]) * (a[1] + b[1])
  }
  const length = Math.hypot(...normal)
  return length < 1e-9 ? [Number.NaN, Number.NaN, Number.NaN] : [normal[0] / length, normal[1] / length, normal[2] / length]
}

