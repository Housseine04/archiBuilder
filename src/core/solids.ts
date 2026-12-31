import { areaOf } from './geometry'
import { thicknessOf, type Joins, type WallEnd } from './joins'
import { flatten } from './path'
import type { Element, Item, Opening, Path, Point, Project, Roof, Slab, Stair, Wall } from './types'
import { find, heightOf, layersOf, resolve, wallHeight } from './values'

/**
 * What an element looks like from the side: upright faces, from one height to another. An unknown height has no end,
 * and neither has an element whose top is not above its base.
 */
export interface Solid {
  faces: Array<readonly [from: Point, to: Point]>
  low: number
  high: number
}

/** An upright opaque face, whose outside is on the left between its two points. */
export interface Screen {
  from: Point
  to: Point
  low: number
  high: number
}

/** Largest gap between an arc and the short segments that replace it. */
const ARC_GAP = 0.005
/** How far a sharp corner stands from the end of the paths, compared with the thickness beside them. */
const SHARPEST = 4

export type Upright = Exclude<Element, Wall | Opening | Item | { type: 'room' }>

export function solidOf(project: Project, element: Upright): Solid {
  const [height, value] = [heightOf.bind(null, project), resolve.bind(null, project)]
  const between = (faces: Solid['faces'], low: number | undefined, high: number | undefined): Solid => ({ faces, ...spanOf(low, high) })
  switch (element.type) {
    case 'slab': case 'roof': {
      const [top, thickness] = [height(element.top), depthOf(project, element)]
      const isFlat = element.type === 'slab' || Object.keys(element.slopes).length === 0
      return between(around(element.outline), minus(top, thickness), isFlat ? top : undefined)
    }
    case 'footing': return between(around(element.outline), minus(height(element.top), value(element.depth)), height(element.top))
    case 'pillar': case 'lift': return between(around(element.outline), height(element.base), height(element.top))
    case 'railing': {
      const [base, tall] = [height(element.base), value(element.height)]
      return between(along(flatten(element.path, false, ARC_GAP)), base, base === undefined || tall === undefined ? undefined : base + tall)
    }
    case 'stair': {
      const width = value(element.width)
      return width === undefined ? between([], undefined, undefined) : between(flightOf(element, width / 2), height(element.from), height(element.to))
    }
  }
}

const spanOf = (low = -Infinity, high = Infinity) => ({ low, high: high > low ? high : Infinity })

/** The edges of a floor or of a flat roof hide what is behind them. Null when it is not known where they are. */
export function edgesOf(project: Project, element: Slab | Roof): Screen[] {
  const { low, high } = solidOf(project, element)
  if (low === -Infinity || high === Infinity) return []
  const faces = around(element.outline)
  // The outside is on the right of a path that runs anticlockwise.
  return faces.map(([from, to]) => (areaOf(element.outline) > 0 ? { from: to, to: from, low, high } : { from, to, low, high }))
}

/** Finds the underside of the first floor or flat roof above a place. It has no end when there is none, or when it is not known. */
export function ceilingsOf(project: Project, floors: ReadonlyArray<Slab | Roof>): (at: Point, low: number) => number {
  const placed = floors.map((floor) => {
    const { faces, low, high } = solidOf(project, floor)
    return { faces, under: high === Infinity ? Infinity : low, top: high, holes: floor.holes.map(around) }
  }).sort((a, b) => a.top - b.top)
  return (at, low) => placed.find(({ faces, top, holes }) =>
    top > low + 1e-6 && isInside(at, faces) && !holes.some((hole) => isInside(at, hole)))?.under ?? Infinity
}

function isInside([x, y]: Point, faces: Solid['faces']): boolean {
  let inside = false
  for (const [a, b] of faces) {
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside
  }
  return inside
}

/** The thickness of a floor or a roof. Undefined as long as one layer is unknown. */
export function depthOf(project: Project, { assembly }: Slab | Roof): number | undefined {
  return layersOf(project, find(project.assemblies, assembly)).reduce<number | undefined>(
    (sum, { thickness }) => (sum === undefined || thickness === undefined ? undefined : sum + thickness), 0)
}

const minus = (a: number | undefined, b: number | undefined) => (a === undefined || b === undefined ? undefined : a - b)

const along = (points: readonly Point[]): Solid['faces'] => points.slice(1).map((to, i) => [points[i]!, to])

function around(outline: Path): Solid['faces'] {
  const points = flatten(outline, true, ARC_GAP)
  return along([...points, points[0]!])
}

/** Each part of a flight with its full width, up to the outside of the corners. */
function flightOf({ path }: Stair, half: number): Solid['faces'] {
  const parts = along(flatten(path, false, ARC_GAP))
  return parts.flatMap(([from, to], i) => {
    const arm = armOf(from, to, half, -half)
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    const [start, end] = [i === 0 ? 0 : -half, i === parts.length - 1 ? length : length + half]
    const corners = [on(arm, half, start), on(arm, half, end), on(arm, -half, end), on(arm, -half, start)]
    return along([...corners, corners[0]!])
  })
}

// ---------------------------------------------------------------- walls

/** A straight part of a wall seen from one of its ends, with its faces at two offsets to the left of `out`. */
interface Arm {
  at: Point
  out: Point
  left: number
  right: number
}

function armOf(from: Point, to: Point, left: number, right: number): Arm {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  return { at: from, out: [(to[0] - from[0]) / length, (to[1] - from[1]) / length], left, right }
}

/** The point at an offset to the left of an arm, at a distance from its end. */
const on = ({ at, out }: Arm, offset: number, distance: number): Point =>
  [at[0] - out[1] * offset + out[0] * distance, at[1] + out[0] * offset + out[1] * distance]

/** Where the left and right faces of an arm start when it forms a corner with another one: before its end on the outside of the corner. */
function cornerOf(a: Arm, b: Arm): [left: number, right: number] {
  const turn = a.out[0] * b.out[1] - a.out[1] * b.out[0]
  if (Math.abs(turn) < 1e-6) return [0, 0]
  // The left face of one meets the right face of the other.
  return ([[a.left, b.right], [a.right, b.left]] as const).map(([mine, other]) => {
    const [p, q] = [on(a, mine, 0), on(b, other, 0)]
    const distance = ((q[0] - p[0]) * b.out[1] - (q[1] - p[1]) * b.out[0]) / turn
    const limit = SHARPEST * Math.max(Math.abs(mine), Math.abs(other))
    return Math.min(limit, Math.max(-limit, distance))
  }) as [number, number]
}

function armAt(project: Project, { wall, side }: WallEnd): Arm {
  const points = flatten(wall.path, false, ARC_GAP)
  const [left, right] = offsetsOf(project, wall)
  return side === 'start' ? armOf(points[0]!, points[1]!, left, right) : armOf(points.at(-1)!, points.at(-2)!, -right, -left)
}

/** The faces to the left of the path. An unknown layer counts for nothing: the wall is at least that thick. */
function offsetsOf(project: Project, wall: Wall): [left: number, right: number] {
  const thickness = thicknessOf(project, wall)
  const left = wall.line === 'left' ? 0 : wall.line === 'right' ? thickness : thickness / 2
  return [left, left - thickness]
}

/** The other end that certainly forms the corner with this one. Of several, the two highest walls do, then the two thickest. */
function partnerOf(project: Project, end: WallEnd): WallEnd | undefined {
  if (end.isOnWall) return undefined
  if (end.with.length < 2) return end.with[0]
  const ends = [end, ...end.with].map((one) => ({ one, height: wallHeight(project, one.wall), thickness: thicknessOf(project, one.wall) }))
  if (ends.some(({ height }) => height === undefined)) return undefined
  const compare = (a: (typeof ends)[0], b: (typeof ends)[0]) => Math.sign(b.height! - a.height!) || Math.sign(b.thickness - a.thickness)
  const [first, second, third] = ends.sort(compare)
  if (compare(second!, third!) === 0) return undefined
  return first!.one === end ? second!.one : second!.one === end ? first!.one : undefined
}

/** A wall as it is seen, and what it hides. Only the façade walls hide something, and glass counts as opaque. */
export function wallSolid(project: Project, wall: Wall, { ends }: Joins, voids: Opening[]): Solid & { screens: Screen[] } {
  const [low, high] = [heightOf(project, wall.base), heightOf(project, wall.top)]
  const [left, right] = offsetsOf(project, wall)
  const points = flatten(wall.path, false, ARC_GAP)
  const parts = along(points).map(([from, to]) => ({ forth: armOf(from, to, left, right), back: armOf(to, from, -right, -left), length: Math.hypot(to[0] - from[0], to[1] - from[1]) }))
  if (parts.length === 0) return { faces: [], ...spanOf(low, high), screens: [] }

  /** Where the faces start and end along each part, when the ends of the wall are cut as given. */
  const spansOf = (start: [left: number, right: number], end: [left: number, right: number]) => parts.map(({ forth, back, length }, i) => {
    const [before, after] = [parts[i - 1], parts[i + 1]]
    const [leftStart, rightStart] = before ? cornerOf(forth, before.back) : start
    const [rightEnd, leftEnd] = after ? cornerOf(back, after.forth) : end
    return { left: [leftStart, length - leftEnd], right: [rightStart, length - rightEnd] } as const
  })
  const cut = (end: WallEnd | undefined, others: WallEnd[]): [number, number] => {
    if (!end || others.length === 0) return [0, 0]
    const cuts = others.map((other) => cornerOf(armAt(project, end), armAt(project, other)))
    return others.length === 1 ? cuts[0]! : [Math.min(0, ...cuts.map(([a]) => a)), Math.min(0, ...cuts.map(([, b]) => b))]
  }
  const [first, last] = ends

  // Seen as long as it may be.
  const longest = spansOf(cut(first, first?.with ?? []), cut(last, last?.with ?? []))
  const faces = parts.flatMap(({ forth }, i): Solid['faces'] => {
    const span = longest[i]!
    return [[on(forth, left, span.left[0]), on(forth, left, span.left[1])], [on(forth, right, span.right[0]), on(forth, right, span.right[1])]]
  })
  faces.push([faces[0]![0], faces[1]![0]], [faces.at(-2)![1], faces.at(-1)![1]])

  // Hiding only what it hides for certain.
  const gaps = voids.map((opening) => [opening.position, opening.width, opening.sill, opening.height].map((param) => resolve(project, param)))
  const screens: Screen[] = []
  if (wall.external && low !== undefined && high !== undefined && gaps.every((gap) => !gap.includes(undefined))) {
    const [a, b] = [first && partnerOf(project, first), last && partnerOf(project, last)]
    const surest = spansOf(cut(first, a ? [a] : []), cut(last, b ? [b] : []))
    let distance = 0
    parts.forEach(({ forth, length }, i) => {
      const holes = (gaps as number[][]).map(([position, width, sill, height]) => ({
        from: position! - distance, to: position! + width! - distance, low: low + sill!, high: low + sill! + height!,
      }))
      const { left: [a, b], right: [c, d] } = surest[i]!
      for (const { from, to, low: bottom, high: top } of without(holes, { from: a, to: b, low, high })) {
        screens.push({ from: on(forth, left, from), to: on(forth, left, to), low: bottom, high: top })
      }
      for (const { from, to, low: bottom, high: top } of without(holes, { from: c, to: d, low, high })) {
        screens.push({ from: on(forth, right, to), to: on(forth, right, from), low: bottom, high: top })
      }
      distance += length
    })
  }
  return { faces, ...spanOf(low, high), screens }
}

interface Panel { from: number; to: number; low: number; high: number }

/** What is left of a panel around its holes. */
function without(holes: Panel[], whole: Panel): Panel[] {
  return holes.reduce((panels, hole) => panels.flatMap((panel) => {
    if (hole.to <= panel.from || hole.from >= panel.to || hole.high <= panel.low || hole.low >= panel.high) return [panel]
    const [from, to] = [Math.max(panel.from, hole.from), Math.min(panel.to, hole.to)]
    return [
      { ...panel, to: from }, { ...panel, from: to },
      { from, to, low: panel.low, high: hole.low }, { from, to, low: hole.high, high: panel.high },
    ].filter((part) => part.to > part.from && part.high > part.low)
  }), whole.to > whole.from ? [whole] : [])
}
