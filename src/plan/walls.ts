import { memo } from '../core/memo'
import type { Element, ElementType, Field, Height, Id, Opening, Param, Point, Project, Storey, Wall } from '../core/types'
import { byId, clean, find, groupBy, heightOf, resolve, wallHeight } from '../core/values'
import { merge, outlineOf, spanOf, widthOf, type Body, type Lean, type Piece } from './body'
import { joinWalls, shapesOf, type Joint } from './joints'
import { offsetsOf, partOf, thicknesses, type Part } from './layers'
import { causeOf, withoutRepeats, type Missing } from './missing'
import { passingOn } from './passing'
import { lengthOf } from '../core/geometry'
import { sizesOf } from '../core/opening'
import { segmentsOf } from '../core/path'
import { isSame, type Polygon } from './polygon'
import { stripOf } from './strip'
import { topsOf, type Tops } from './tops'

export { assemblyThickness } from './layers'

/** Ends this close are the same point. */
const SAME = 0.001
/** Sums of decimal metres are not exact: an opening may pass the edge of its wall by this much. */
const NEAR = 1e-4

interface PlacedOpening {
  id: Id
  /** Through the whole thickness, from one jamb to the other. */
  polygon: Polygon
  /** Distances along the wall path. */
  from: number
  to: number
  lean: Lean
}

/** `sill` and `head` are heights above the base of the wall. */
type CompleteOpening = PlacedOpening & { sill: number; head: number }

/** `ok` is false when the wall cannot be drawn at all: its path or its thickness is not known. */
export type WallShape =
  | Part & {
      ok: true
      thickness: number
      openings: CompleteOpening[]
      /** Openings that have a place in plan but are not cut: their sill or height is unknown, or they do not fit in the wall. */
      incomplete: PlacedOpening[]
      /**
       * Its part above a height, when it is made of something else, with the same openings, and what covers it, from the height where it begins.
       * These are above the base of the wall, and undefined while a value that decides them is unknown.
       */
      upper?: Part & { from: number | undefined; openings: CompleteOpening[] }
      cap?: { outline: Polygon; from: number | undefined }
      missing: Missing[]
    }
  | { ok: false; missing: Missing[] }

/** The walls of one storey and those that pass through it, ready to be shaped. Those that cannot be shaped yet are listed with what they miss. */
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

const grouped = new WeakMap<Project, Map<string, { list: Element[]; isSorted: boolean }>>()

/** The elements of one kind on a storey, in the order of their names. Every reader of a project gets the same list: it is not to be changed. */
export function elementsOf<T extends ElementType>(project: Project, storey: Id, type: T): Of<T>[] {
  let groups = grouped.get(project)
  if (!groups) {
    groups = new Map()
    for (const element of Object.values(project.elements)) {
      const key = `${element.type} ${element.storey}`
      const group = groups.get(key)
      if (group) group.list.push(element)
      else groups.set(key, { list: [element], isSorted: false })
    }
    grouped.set(project, groups)
  }
  const group = groups.get(`${type} ${storey}`)
  if (!group) return []
  if (!group.isSorted) group.list.sort(byId)
  group.isSorted = true
  return group.list as Of<T>[]
}

/** The walls that stand on a storey, and those of other storeys that its plan cuts. */
export const wallsOn = (project: Project, storeyId: Id): Wall[] =>
  [...elementsOf(project, storeyId, 'wall'), ...passingOn(project, storeyId).through.filter((element) => element.type === 'wall')].sort(byId)

export function storeyWalls(project: Project, storeyId: Id): StoreyWalls {
  const result: StoreyWalls = { walls: [], bodies: [], joints: [], incomplete: [] }
  const ends: Point[] = []
  const shared = (point: Point): Point => {
    const near = ends.find(([x, y]) => Math.hypot(x - point[0], y - point[1]) <= SAME)
    if (!near) ends.push(point)
    return near ?? point
  }
  for (const wall of wallsOn(project, storeyId)) {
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
    const offsets = offsetsOf(wall.line, 0, found.values)
    const widest = Math.max(offsets[0]!, -offsets.at(-1)!)
    result.walls.push(wall)
    // A wall that is what it was keeps its body, and with it the cuts that were made in it.
    result.bodies.push(keptBody(wall, [wallHeight(project, wall), ...offsets, ...joined[0]!, ...joined.at(-1)!], () =>
      ({ id: wall.id, strips: segments.map((segment) => stripOf(segment, widest)), offsets, height: wallHeight(project, wall), leftOut: 0 })))
  }
  result.joints = joinWalls(result.bodies)
  return result
}

const keptBody = memo<Wall, Body>()
const keptJoined = memo<Storey, JoinedWalls>()
const keptOutlines = new WeakMap<Wall, Polygon>()
const keptShapes = memo<Storey, ReadonlyMap<Id, WallShape>>()
const keptShape = memo<Wall, WallShape>()

/** The rooms, the drawings and the volumes all start here, so the joints of a storey are worked out once for each change of its walls. */
export function joinedWalls(project: Project, storeyId: Id): JoinedWalls {
  const entry = find(project.storeys, storeyId)
  const make = () => {
    const storey = storeyWalls(project, storeyId)
    const pieces = shapesOf(storey.bodies, storey.joints)
    return { ...storey, pieces, outlines: pieces.map((piece, i) => steady(storey.walls[i]!, outlineOf(piece))) }
  }
  return entry ? keptJoined(entry, [project.assemblies, project.globals, project.levels, ...wallsOn(project, storeyId)], make) : make()
}

/** The outline that a wall had before, when it is still the same: what was made from it is then still right. */
function steady(wall: Wall, outline: Polygon): Polygon {
  const before = keptOutlines.get(wall)
  if (before && isSame(before, outline)) return before
  keptOutlines.set(wall, outline)
  return outline
}

/** The shape of each wall of a storey and of those that pass through it, with its openings. */
export function wallShapes(project: Project, storeyId: Id): ReadonlyMap<Id, WallShape> {
  const joined = joinedWalls(project, storeyId)
  const ids = new Set(joined.walls.map(({ id }) => id))
  const all = Object.values(project.elements).filter((element) => element.type === 'opening').filter(({ wall }) => ids.has(wall)).sort(byId)
  const make = () => {
    const openings = groupBy(all, (opening) => opening.wall)
    const tops = topsOf(project, joined)
    return new Map<Id, WallShape>([
      ...joined.incomplete.map(({ wall, missing }): [Id, WallShape] => [wall.id, { ok: false, missing }]),
      ...joined.walls.map((wall, i): [Id, WallShape] => {
        const [own, top] = [openings.get(wall.id) ?? [], tops.get(wall.id)]
        const inputs = [joined.outlines[i], top, project.assemblies, project.globals, project.levels, ...own]
        return [wall.id, keptShape(wall, inputs, () => shapeOf(project, wall, joined.bodies[i]!, joined.pieces[i]!, own, top))]
      }),
    ])
  }
  const entry = find(project.storeys, storeyId)
  return entry ? keptShapes(entry, [joined, project.globals, ...all], make) : make()
}

function shapeOf(project: Project, wall: Wall, body: Body, pieces: Piece[], openings: Opening[], top: Tops | undefined): WallShape {
  const length = lengthOf(wall.path)
  const missing: Missing[] = []
  const read = (param: Param, id: Id, field: Field) => {
    const value = resolve(project, param)
    if (value === undefined) missing.push(causeOf(project, param, { in: 'elements', id, field }))
    return value
  }
  /** What keeps a height from being known. */
  const seek = ({ level, offset }: Height, id: Id, field: Field) => {
    if (heightOf(project, { level }) === undefined) missing.push({ in: 'levels', id: level, field: ['elevation'] })
    if (offset) read(offset, id, [...field, 'offset'])
  }

  const complete: CompleteOpening[] = []
  const incomplete: PlacedOpening[] = []
  for (const opening of openings) {
    const { id, sillAt, headAt, jambs } = opening
    const from = read(opening.position, id, ['position'])
    const width = read(opening.width, id, ['width'])
    const { sill, height } = sizesOf(project, opening)
    if (sillAt) seek(sillAt, id, ['sillAt'])
    else read(opening.sill, id, ['sill'])
    if (headAt) seek(headAt, id, ['headAt'])
    else read(opening.height, id, ['height'])
    if (sillAt || headAt) seek(wall.base, wall.id, ['base'])
    // While its angle is unknown, a jamb is shown square to the wall.
    const [start = 90, end = 90] = (['start', 'end'] as const).map((side) => jambs?.[side] && read(jambs[side], id, ['jambs', side]))
    if (from === undefined || width === undefined) continue
    const to = from + width
    const lean = [leanOf(start), leanOf(end)] as const
    const polygon = between(body, pieces, from, to, lean)
    if (!polygon) continue
    const placed = { id, polygon, from, to, lean }
    const isTooHigh = sill !== undefined && height !== undefined && body.height !== undefined && sill + height > body.height + NEAR
    const isInside = from >= -NEAR && to <= length + NEAR && !isTooHigh && !(sill !== undefined && sill < -NEAR)
    if (sill === undefined || height === undefined || height <= NEAR || !isInside || crosses(placed, body)) incomplete.push(placed)
    else complete.push({ ...placed, sill, head: sill + height })
  }
  const inOrder = (a: PlacedOpening, b: PlacedOpening) => a.from - b.from || (a.id < b.id ? -1 : 1)
  complete.sort(inOrder)

  const shape = {
    ...partOf(project, wall.assembly, body, pieces),
    ok: true as const,
    thickness: widthOf(body),
    openings: complete,
    incomplete: incomplete.sort(inOrder),
  }
  if (!top) return { ...shape, missing: withoutRepeats(missing) }

  const aboveBase = (height: number | undefined) => {
    const base = heightOf(project, wall.base)
    return height === undefined || base === undefined ? undefined : clean(height - base)
  }
  const { upper, cap } = top
  missing.push(...top.missing)
  if (wall.upper) seek(wall.upper.from, wall.id, ['upper', 'from'])
  return {
    ...shape,
    ...(wall.upper && upper && {
      upper: {
        ...partOf(project, wall.upper.assembly, upper.body, upper.pieces),
        from: aboveBase(heightOf(project, wall.upper.from)),
        openings: complete.map((one) => ({ ...one, polygon: between(upper.body, upper.pieces, one.from, one.to, one.lean) ?? one.polygon })),
      },
    }),
    ...(cap && { cap: { outline: cap.outline, from: body.height === undefined || cap.thickness === undefined ? undefined : clean(body.height - cap.thickness) } }),
    missing: withoutRepeats(missing),
  }
}

const leanOf = (angle: number) => (angle === 90 ? 0 : 1 / Math.tan((angle * Math.PI) / 180))

/** Whether the two jambs of an opening meet before they have gone through the wall. */
export const crosses = ({ from, to, lean: [start, end] }: Pick<PlacedOpening, 'from' | 'to' | 'lean'>, { offsets }: Pick<Part, 'offsets'>): boolean =>
  [offsets[0]!, offsets.at(-1)!].some((offset) => to + end * offset - from - start * offset <= NEAR)

/** The part of a wall between two distances along its path. Null when the wall has nothing there. */
function between(body: Body, pieces: Piece[], from: number, to: number, lean: Lean): Polygon | null {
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
      const part = spanOf(piece, body.offsets, cutStart ? a : null, cutEnd ? b : null, lean)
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
