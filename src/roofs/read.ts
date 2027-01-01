import { flatten } from '../core/path'
import { roofOpeningName, roofValueName } from '../core/roof'
import type { Field, Param, Path, Point, Project, Roof, RoofOpening } from '../core/types'
import { find } from '../core/values'
import { boxesMeet, boxOf, contains, signedArea } from '../plan/polygon'
import { missingValues, readingOf } from '../shapes/reading'
import { cross, distance, minus, SAME, unit } from './net'
import type { Answer, DormerForm, RoofForm, SideForm, WindowForm } from './types'

/** Largest gap between an arc and the planes that replace it, in metres, where the roof slopes down to it. Display precision, not a building value. */
export const ARC_GAP = 0.005

interface Ring {
  points: Point[]
  sides: number[]
  /** The project goes round it the other way: what is measured along a side is then measured from its other end. */
  isTurned: boolean
}

/** A roof with sloped sides. `waiting` names what is unknown about the openings that are left out. */
export interface RoofReading {
  form: RoofForm
  waiting: string[]
}

export function readRoof(project: Project, roof: Roof): Answer<RoofReading> {
  const read = readingOf(project)
  const valueOf = (reading: typeof read, param: Param, ...at: Field) => reading.value(param, roofValueName(roof, at)!)
  const value = (param: Param, ...at: Field) => valueOf(read, param, ...at)

  const top = read.height(roof.top, 'le décalage de son dessus')
  const layers = read.thicknesses(find(project.assemblies, roof.assembly))
  const sides = new Map<number, SideForm>()
  for (const side of new Set([...Object.keys(roof.slopes), ...Object.keys(roof.sides ?? {})].map(Number))) {
    const { overhang, gable, upper } = roof.sides?.[side] ?? {}
    if (!roof.slopes[side] && (gable || upper)) read.unknown.push(roofValueName(roof, ['slopes', side])!)
    sides.set(side, {
      slope: roof.slopes[side] ? value(roof.slopes[side], 'slopes', side) : null,
      overhang: overhang ? value(overhang, 'sides', side, 'overhang') : 0,
      gable: gable ? value(gable, 'sides', side, 'gable') : 0,
      upper: upper ? { from: value(upper.height, 'sides', side, 'upper', 'height'), slope: value(upper.slope, 'sides', side, 'upper', 'slope') } : null,
    })
  }
  const flatAbove = roof.flatAbove ? value(roof.flatAbove, 'flatAbove') : null
  if (read.unknown.length > 0) return { ok: false, reason: missingValues(once(read.unknown)) }

  const rings = ringsOf(roof)
  if (!rings) return { ok: false, reason: "son contour n'entoure aucune surface" }
  if (!areApart(rings)) return { ok: false, reason: 'une de ses trémies sort de son contour, ou en touche une autre' }
  const high = flatAbove === null ? undefined : [...sides].find(([, { slope, gable }]) => slope !== null && gable >= flatAbove)
  if (high) return { ok: false, reason: `sa partie plate n'est pas au-dessus du pignon du côté ${high[0] + 1}` }

  const waiting: string[] = []
  const openings = (roof.openings ?? []).flatMap((opening, i) => {
    const own = readingOf(project)
    const form = openingForm(opening, rings, (param, ...at) => valueOf(own, param, 'openings', i, ...at))
    waiting.push(...own.unknown)
    return own.unknown.length > 0 ? [] : [form]
  })
  return {
    ok: true, made: {
      waiting: once(waiting),
      form: {
        rings: rings.map(({ points, sides: own }) => ({ points, sides: own })), sides, top, flatAbove, eaves: roof.eaves ?? 'plumb', layers,
        windows: openings.filter((form) => 'length' in form), dormers: openings.filter((form) => 'height' in form),
      },
    },
  }
}

const once = (names: string[]) => [...new Set(names)]

/** The outline and the holes as the roof engine goes round them. Null when there is no surface. */
function ringsOf({ outline, holes, slopes }: Roof): Ring[] | null {
  let first = 0
  const [outer, ...inner] = [outline, ...holes].map((path, i) => {
    const ring = ringOf(path, first, i === 0 ? 1 : -1, (side) => slopes[side] !== undefined)
    first += path.points.length
    return ring
  })
  return outer ? [outer, ...inner.filter((ring) => ring !== null)] : null
}

function ringOf(path: Path, first: number, turn: 1 | -1, isSloped: (side: number) => boolean): Ring | null {
  const corners = path.points.flatMap((from, i) => {
    const to = path.points[(i + 1) % path.points.length]!
    return flatten({ points: [from, to], bulges: { 0: path.bulges?.[i] ?? 0 } }, false, isSloped(first + i) ? ARC_GAP : undefined).slice(0, -1).map((point) => ({ point, side: first + i }))
  })
  const points = corners.map(({ point }) => point)
  const sides = corners.map(({ side }) => side)
  const size = signedArea(points)
  if (Math.abs(size) < 1e-9) return null
  if (Math.sign(size) === turn) return { points, sides, isTurned: false }
  return { points: points.toReversed(), sides: [...sides.slice(0, -1).reverse(), sides.at(-1)!], isTurned: true }
}

/** Whether every hole is inside the outline and outside the others, without touching them. */
function areApart(rings: readonly Ring[]): boolean {
  const [outer, ...holes] = rings.map(({ points }) => points)
  return holes.every((hole, i) => contains({ outer: outer!, holes: [] }, hole[0]!) && !meet(hole, outer!)
    && holes.every((other, k) => k === i || (!contains({ outer: other, holes: [] }, hole[0]!) && !meet(hole, other))))
}

const meet = (one: readonly Point[], other: readonly Point[]) => one.some((a, i) => {
  const b = one[(i + 1) % one.length]!
  return other.some((c, k) => {
    const d = other[(k + 1) % other.length]!
    return boxesMeet(boxOf([a, b]), boxOf([c, d]), SAME) && isAcross(a, b, c, d) && isAcross(c, d, a, b)
  })
})

/** Whether two points are on both sides of a line, or on it. */
function isAcross(a: Point, b: Point, ...others: [Point, Point]): boolean {
  const along = unit(a, b)
  const away = others.map((point) => cross(along, minus(point, a)))
  return Math.min(...away) < SAME && Math.max(...away) > -SAME
}

function openingForm(opening: RoofOpening, rings: readonly Ring[], value: (param: Param, ...at: Field) => number): WindowForm | DormerForm {
  const { id, side } = opening
  const [position, up, width] = [value(opening.position, 'position'), value(opening.up, 'up'), value(opening.width, 'width')]
  const ring = rings.find(({ sides, isTurned }) => isTurned && sides.includes(side))
  const start = ring ? ring.sides.indexOf(side) : 0
  const place = {
    id, side, up, width, name: roofOpeningName(opening),
    position: ring ? distance(ring.points[start]!, ring.points[(start + 1) % ring.points.length]!) - position - width : position,
  }
  if (opening.kind === 'window') return { ...place, length: value(opening.length, 'length') }
  const { slopes, overhang } = opening
  return {
    ...place, height: value(opening.height, 'height'), walls: value(opening.walls, 'walls'),
    front: slopes.front ? value(slopes.front, 'slopes', 'front') : null,
    sides: slopes.sides ? value(slopes.sides, 'slopes', 'sides') : null,
    overhang: overhang ? value(overhang, 'overhang') : 0,
  }
}
