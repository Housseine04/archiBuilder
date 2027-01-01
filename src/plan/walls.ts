import type { Assembly, Element, ElementType, Id, Layer, Opening, Point, Project, Wall } from '../core/types'
import { memo } from '../core/memo'
import { byId, find, groupBy, resolve, wallHeight } from '../core/values'
import { layersOf, merge, outlineOf, spanOf, widthOf, type Body, type Piece } from './body'
import { joinWalls, shapesOf, type Joint } from './joints'
import { causeOf, withoutRepeats, type Missing } from './missing'
import { lengthOf } from '../core/geometry'
import { segmentsOf } from '../core/path'
import { isSame, type Polygon } from './polygon'
import { stripOf } from './strip'

/** Ends this close are the same point. */
const SAME = 0.001
/** Sums of decimal metres are not exact: an opening may pass the edge of its wall by this much. */
const NEAR = 1e-4

interface PlacedOpening {
  id: Id
  /** Through the whole thickness, cut square to the path at both jambs. */
  polygon: Polygon
  /** Distances along the wall path. */
  from: number
  to: number
}

/** `ok` is false when the wall cannot be drawn at all: its path or its thickness is not known. */
export type WallShape =
  | {
      ok: true
      outline: Polygon
      layers: { layer: Layer; polygon: Polygon }[]
      thickness: number
      /** `sill` and `head` are heights above the base of the wall. */
      openings: (PlacedOpening & { sill: number; head: number })[]
      /** Openings that have a place in plan but are not cut: their sill or height is unknown, or they do not fit in the wall. */
      incomplete: PlacedOpening[]
      missing: Missing[]
    }
  | { ok: false; missing: Missing[] }

/** The walls of one storey, ready to be shaped. Those that cannot be shaped yet are listed with what they miss. */
export interface StoreyWalls {
  walls: Wall[]
  bodies: Body[]
  joints: [Joint, Joint][]
  incomplete: { wall: Wall; missing: Missing[] }[]
}

/** The same walls, cut where they meet. */
export interface JoinedWalls extends StoreyWalls {
  pieces: Piece[][]
  outlines: Polygon[]
}

type Of<T extends ElementType> = Extract<Element, { type: T }>

export function elementsOf<T extends ElementType>(project: Project, storey: Id, type: T): Of<T>[] {
  return Object.values(project.elements)
    .filter((element): element is Of<T> => element.type === type && element.storey === storey)
    .sort(byId)
}

function thicknesses(project: Project, id: Id): { assembly: Assembly; values: number[] } | { missing: Missing[] } {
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

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

/** The sum of the layers. Undefined as long as one of them is unknown. */
export function assemblyThickness(project: Project, assemblyId: Id): number | undefined {
  const found = thicknesses(project, assemblyId)
  return 'values' in found ? sum(found.values) : undefined
}

export function storeyWalls(project: Project, storeyId: Id): StoreyWalls {
  const result: StoreyWalls = { walls: [], bodies: [], joints: [], incomplete: [] }
  const ends: Point[] = []
  const shared = (point: Point): Point => {
    const near = ends.find(([x, y]) => Math.hypot(x - point[0], y - point[1]) <= SAME)
    if (!near) ends.push(point)
    return near ?? point
  }
  for (const wall of elementsOf(project, storeyId, 'wall')) {
    const found = thicknesses(project, wall.assembly)
    const missing = 'missing' in found ? found.missing : []
    const { points, bulges } = wall.path
    const joined = points.map((point, i) => (i === 0 || i === points.length - 1 ? shared(point) : point))
    const segments = segmentsOf({ points: joined, bulges }, false)
    if (segments.length === 0) missing.push({ in: 'elements', id: wall.id, field: ['path'] })
    if ('missing' in found || missing.length > 0) {
      result.incomplete.push({ wall, missing })
      continue
    }
    const total = sum(found.values)
    const offsets = [wall.line === 'left' ? 0 : wall.line === 'right' ? total : total / 2]
    for (const value of found.values) offsets.push(offsets.at(-1)! - value)
    const widest = Math.max(offsets[0]!, -offsets.at(-1)!)
    result.walls.push(wall)
    result.bodies.push({ id: wall.id, strips: segments.map((segment) => stripOf(segment, widest)), offsets, height: wallHeight(project, wall), leftOut: 0 })
  }
  result.joints = joinWalls(result.bodies)
  return result
}

const keptJoined = memo<Wall, JoinedWalls>()
const keptOutlines = new WeakMap<Wall, Polygon>()
const keptShapes = memo<Wall, ReadonlyMap<Id, WallShape>>()
const keptShape = memo<Wall, WallShape>()

/** The rooms, the drawings and the volumes all start here, so the joints of a storey are worked out once for each change of its walls. */
export function joinedWalls(project: Project, storeyId: Id): JoinedWalls {
  const all = elementsOf(project, storeyId, 'wall')
  const make = () => {
    const storey = storeyWalls(project, storeyId)
    const pieces = shapesOf(storey.bodies, storey.joints)
    return { ...storey, pieces, outlines: pieces.map((piece, i) => steady(storey.walls[i]!, outlineOf(piece))) }
  }
  return all[0] ? keptJoined(all[0], [project.assemblies, project.globals, project.levels, ...all], make) : make()
}

/** The outline that a wall had before, when it is still the same: what was made from it is then still right. */
function steady(wall: Wall, outline: Polygon): Polygon {
  const before = keptOutlines.get(wall)
  if (before && isSame(before, outline)) return before
  keptOutlines.set(wall, outline)
  return outline
}

/** The shape of each wall of a storey, with its openings. */
export function wallShapes(project: Project, storeyId: Id): ReadonlyMap<Id, WallShape> {
  const joined = joinedWalls(project, storeyId)
  const make = () => {
    const openings = groupBy(elementsOf(project, storeyId, 'opening'), (opening) => opening.wall)
    return new Map<Id, WallShape>([
      ...joined.incomplete.map(({ wall, missing }): [Id, WallShape] => [wall.id, { ok: false, missing }]),
      ...joined.walls.map((wall, i): [Id, WallShape] => {
        const own = openings.get(wall.id) ?? []
        const inputs = [joined.outlines[i], project.assemblies, project.globals, project.levels, ...own]
        return [wall.id, keptShape(wall, inputs, () => shapeOf(project, wall, joined.bodies[i]!, joined.pieces[i]!, joined.outlines[i]!, own))]
      }),
    ])
  }
  const [first] = elementsOf(project, storeyId, 'wall')
  return first ? keptShapes(first, [joined, project.globals, ...elementsOf(project, storeyId, 'opening')], make) : make()
}

function shapeOf(project: Project, wall: Wall, body: Body, pieces: Piece[], outline: Polygon, openings: Opening[]): WallShape {
  const { offsets } = body
  const cut = pieces.map((piece) => layersOf(piece, offsets))
  const layers = find(project.assemblies, wall.assembly)!.layers.flatMap((layer, k) => {
    const polygon = merge(cut.flatMap((polygons) => polygons[k] ?? []))
    return polygon ? [{ layer, polygon }] : []
  })

  const length = lengthOf(wall.path)
  const missing: Missing[] = []
  const complete: (PlacedOpening & { sill: number; head: number })[] = []
  const incomplete: PlacedOpening[] = []
  for (const opening of openings) {
    const read = (field: 'position' | 'width' | 'sill' | 'height') => {
      const value = resolve(project, opening[field])
      if (value === undefined) missing.push(causeOf(project, opening[field], { in: 'elements', id: opening.id, field: [field] }))
      return value
    }
    const from = read('position')
    const width = read('width')
    const sill = read('sill')
    const height = read('height')
    if (from === undefined || width === undefined) continue
    const to = from + width
    const polygon = between(body, pieces, from, to)
    if (!polygon) continue
    const placed = { id: opening.id, polygon, from, to }
    const isTooHigh = sill !== undefined && height !== undefined && body.height !== undefined && sill + height > body.height + NEAR
    const isInside = from >= -NEAR && to <= length + NEAR && !isTooHigh && !(sill !== undefined && sill < -NEAR)
    if (sill === undefined || height === undefined || !isInside) incomplete.push(placed)
    else complete.push({ ...placed, sill, head: sill + height })
  }
  const inOrder = (a: PlacedOpening, b: PlacedOpening) => a.from - b.from || (a.id < b.id ? -1 : 1)
  return {
    ok: true,
    outline,
    layers,
    thickness: offsets[0]! - offsets.at(-1)!,
    openings: complete.sort(inOrder),
    incomplete: incomplete.sort(inOrder),
    missing: withoutRepeats(missing),
  }
}

/** The part of a wall between two distances along its path. Null when the wall has nothing there. */
function between(body: Body, pieces: Piece[], from: number, to: number): Polygon | null {
  const near = 1e-6
  const parts: Polygon[] = []
  let start = 0
  body.strips.forEach((strip, i) => {
    const a = Math.max(0, from - start)
    const b = Math.min(strip.length, to - start)
    const piece = pieces.find((one) => one.strip === strip)
    if (piece && b - a > near) {
      const cutStart = i === 0 || from - start > -near
      const cutEnd = i === body.strips.length - 1 || to - start < strip.length + near
      const part = spanOf(piece, body.offsets, cutStart ? a : null, cutEnd ? b : null)
      if (part) parts.push(part)
    }
    start += strip.length
  })
  return merge(parts)
}

/** The body of each wall between its first and last structure layers. A wall without structure keeps its faces. */
export function structureOf(project: Project, { walls, bodies }: StoreyWalls): Body[] {
  return bodies.map((body, i) => {
    const { layers } = find(project.assemblies, walls[i]!.assembly)!
    const first = layers.findIndex((layer) => layer.role === 'structure')
    const last = layers.findLastIndex((layer) => layer.role === 'structure')
    if (first < 0 || body.offsets[first] === body.offsets[last + 1]) return body
    const offsets = [body.offsets[first]!, body.offsets[last + 1]!]
    return { ...body, offsets, leftOut: widthOf(body) - widthOf({ offsets }) }
  })
}
