import { capital, quoted } from '../core/french'
import { segmentsOf } from '../core/geometry'
import { flatten } from '../core/path'
import type { Height, Param, Path, Point, Project } from '../core/types'
import { find, heightOf, resolve } from '../core/values'
import { signedArea, type Polygon } from '../plan/polygon'
import { stationsOf } from '../shapes/ribbon'
import { ARC_GAP } from './constants'
import { heightOn, planeOf } from './plane'
import type { Cut, Dig, GroundQuestion, Place, Plane, Retaining, Side } from './types'

/** Two sides that turn less than this are one line. */
const STRAIGHT = 1e-4

interface Floor {
  polygon: Polygon
  bottom: Plane
}

/** One side of the bottom, retaining walls included, anticlockwise around it: the ground is on its right. */
interface Rim {
  from: Place
  to: Place
  hold: Hold
}

interface Dug {
  floors: Floor[]
  rims: Rim[]
  walls: Floor[]
}

/** What holds a side, once its values are known. */
interface Hold {
  /** Of the retaining wall, or 0. */
  thickness: number
  /** In degrees from the horizontal. Null: cut upright. */
  slope: number | null
}

const OPEN: Hold = { thickness: 0, slope: null }

export interface DigReading {
  cuts: Cut[]
  walls: Retaining[]
  questions: GroundQuestion[]
  problems: string[]
}

type Field = Extract<GroundQuestion['in'], { dig: string }>['field']

/** What a dig takes out of the ground. `sky` is higher than all of the land. */
export function readDig(project: Project, dig: Dig, sky: number): DigReading {
  const questions = new Map<Field, GroundQuestion>()
  const noun = dig.kind === 'well' ? 'cour anglaise' : 'rampe'
  const name = `la ${noun}${dig.name ? ` ${quoted(dig.name)}` : ''}`
  /** The core already asks for the height of a level. */
  let isLevelMissing = false
  const ask = (field: Field, text: string) => {
    questions.set(field, { id: `ground:${dig.id}:${field}`, text, in: { dig: dig.id, field }, candidates: [] })
    return Number.NaN
  }
  const height = (where: Height, field: Field, what: string) => {
    const known = heightOf(project, where)
    if (known !== undefined) return known
    isLevelMissing ||= heightOf(project, { level: where.level }) === undefined
    return isLevelMissing ? Number.NaN : ask(field, `Quel est le décalage entre le niveau ${quoted(find(project.levels, where.level)!.name)} et ${what} de ${name}, en mètres ?`)
  }
  const value = (param: Param, field: Field, text: string) => resolve(project, param) ?? ask(field, text)
  const holdOf = (side: Side | undefined): Hold => {
    if (side?.hold === 'wall') return { slope: null, thickness: value(side.thickness, 'thickness', `Quelle est l'épaisseur des murs de soutènement de ${name}, en mètres ?`) }
    if (side?.hold === 'slope') return { thickness: 0, slope: value(side.angle, 'angle', `Quelle est la pente des talus de ${name}, en degrés ?`) }
    return OPEN
  }

  const holds = (dig.kind === 'well' ? dig.outline.points.map((_, i) => dig.sides[i]) : [dig.left, dig.right]).map(holdOf)
  const dug = dig.kind === 'well'
    ? wellOf(dig.outline, height(dig.bottom, 'bottom', 'le fond'), holds)
    : rampOf(dig.path, value(dig.width, 'width', `Quelle est la largeur de ${name}, en mètres ?`), [height(dig.from, 'from', 'le départ'), height(dig.to, 'to', "l'arrivée")], holds as [Hold, Hold])
  const without = (reason?: string): DigReading =>
    ({ cuts: [], walls: [], questions: [...questions.values()], problems: reason ? [`${capital(name)} n'est pas creusée : ${reason}.`] : [] })
  if (questions.size > 0 || isLevelMissing) return without()
  if (holds.some(({ slope }) => slope !== null && !(slope > 0 && slope < 90))) return without("la pente d'un talus se mesure depuis l'horizontale, entre 0 et 90 degrés")
  if (!dug) return without("son contour n'entoure aucune surface, ou ses murs n'y tiennent pas")
  const slopes = slopesOf(dug.rims, sky)
  return {
    cuts: [...dug.floors, ...slopes.floors].map((floor) => ({ ...floor, high: Infinity, by: 'dig' })),
    walls: [...dug.walls, ...slopes.walls].map((wall) => ({ dig: dig.id, ...wall })),
    questions: [], problems: [],
  }
}

// ---------------------------------------------------------------- the bottom

function wellOf(outline: Path, height: number, holds: readonly Hold[]): Dug | null {
  const parts = segmentsOf(outline, true).flatMap(({ from, to, bulge }, i) => {
    const points = flatten({ points: [from, to], ...(bulge !== 0 && { bulges: { 0: bulge } }) }, false, ARC_GAP)
    return points.slice(1).map((end, k) => ({ from: points[k]!, to: end, hold: holds[i]! }))
  })
  const isClockwise = signedArea(parts.map(({ from }) => from)) < 0
  const sides = (isClockwise ? parts.reverse().map(({ from, to, hold }) => ({ from: to, to: from, hold })) : parts)
    .map((side) => ({ ...side, along: unit(side.from, side.to) }))
  if (sides.length < 3) return null

  /** Around each corner, the end of the side before it and the start of the side after it, outside their walls. */
  const corners = sides.map(({ from: [x, y], along: b, hold: { thickness: after } }, i) => {
    const { along: a, hold: { thickness: before } } = sides.at(i - 1)!
    const turn = a[0] * b[1] - a[1] * b[0]
    if (Math.abs(turn) < STRAIGHT) return [[x + a[1] * before, y - a[0] * before], [x + b[1] * after, y - b[0] * after]] as const
    const corner: Point = [x + (b[0] * before - a[0] * after) / -turn, y + (b[1] * before - a[1] * after) / -turn]
    return [corner, corner] as const
  })
  const outer = sides.map((side, i) => ({ ...side, start: corners[i]![1] as Point, end: corners[(i + 1) % corners.length]![0] as Point }))
  if (outer.some(({ start, end, along }) => (end[0] - start[0]) * along[0] + (end[1] - start[1]) * along[1] <= 0)) return null

  const bottom: Plane = [0, 0, height]
  const place = ([x, y]: Point): Place => [x, y, height]
  const rims = outer.flatMap(({ start, end, hold }, i): Rim[] => {
    const next = outer[(i + 1) % outer.length]!.start
    const isJoined = Math.hypot(next[0] - end[0], next[1] - end[1]) < 1e-9
    return [{ from: place(start), to: place(end), hold }, ...(isJoined ? [] : [{ from: place(end), to: place(next), hold: OPEN }])]
  })
  return {
    floors: [{ polygon: { outer: rims.map(({ from: [x, y] }) => [x, y]), holes: [] }, bottom }],
    rims,
    walls: outer.flatMap(({ from, to, start, end, hold }) => (hold.thickness > 0 ? [{ polygon: { outer: [from, start, end, to], holes: [] }, bottom }] : [])),
  }
}

function rampOf(path: Path, width: number, [from, to]: readonly [number, number], [left, right]: readonly [Hold, Hold]): Dug | null {
  const stations = stationsOf(path, 0, Infinity)
  let length = 0
  const distances = stations.map(({ at: [x, y] }, i) => {
    const before = stations[i - 1]?.at ?? [x, y]
    return (length += Math.hypot(x - before[0], y - before[1]))
  })
  const lineAt = (offset: number) => stations.map(({ at: [x, y], left: [nx, ny] }, i): Place =>
    [x + nx * offset, y + ny * offset, from + ((to - from) * distances[i]!) / length])
  const [inner, outer] = [[width / 2, -width / 2], [width / 2 + left.thickness, -width / 2 - right.thickness]].map((offsets) => offsets.map(lineAt)) as [[Place[], Place[]], [Place[], Place[]]]
  const goesOn = (line: readonly Place[]) => line.slice(1).every(([x, y], i) => {
    const [[ax, ay], [[px, py], [qx, qy]]] = [line[i]!, [stations[i]!.at, stations[i + 1]!.at]]
    return (x - ax) * (qx - px) + (y - ay) * (qy - py) > 0
  })
  if (length === 0 || !(width > 0) || !outer.every(goesOn)) return null
  const last = stations.length - 1
  const [[clearLeft, clearRight], [farLeft, farRight]] = [inner, outer]
  return {
    floors: bandOf(farLeft, farRight),
    rims: [
      ...farRight.slice(1).map((end, i) => ({ from: farRight[i]!, to: end, hold: right })),
      { from: farRight[last]!, to: farLeft[last]!, hold: OPEN },
      ...farLeft.slice(1).map((end, i) => ({ from: end, to: farLeft[i]!, hold: left })).reverse(),
      { from: farLeft[0]!, to: farRight[0]!, hold: OPEN },
    ],
    walls: [...(left.thickness > 0 ? bandOf(farLeft, clearLeft) : []), ...(right.thickness > 0 ? bandOf(clearRight, farRight) : [])],
  }
}

/** The surface between two lines that run side by side. */
const bandOf = (left: readonly Place[], right: readonly Place[]): Floor[] => left.slice(1).flatMap((_, i): Floor[] => {
  const corners = [right[i]!, right[i + 1]!, left[i + 1]!, left[i]!] as const
  const plane = planeOf(corners[0], corners[1], corners[2])
  if (plane && Math.abs(heightOn(plane, flat(corners[3])) - corners[3][2]) < 1e-9) return [floorOf(corners, plane)]
  return [[corners[0], corners[1], corners[2]], [corners[0], corners[2], corners[3]]].flatMap((half) => {
    const own = planeOf(half[0]!, half[1]!, half[2]!)
    return own ? [floorOf(half, own)] : []
  })
})

const floorOf = (corners: readonly Place[], bottom: Plane): Floor => ({ polygon: { outer: corners.map(flat), holes: [] }, bottom })

// ---------------------------------------------------------------- the slopes

/**
 * The slopes that rise from the sides of a bottom, up to a height. Two that meet share the line where their planes cross.
 * A retaining wall beside a slope goes on along it, as the earth there stands upright too.
 */
function slopesOf(rims: readonly Rim[], sky: number): Pick<Dug, 'floors' | 'walls'> {
  const sides = rims.map(({ from, to, hold: { slope, thickness } }) => {
    const along = unit(flat(from), flat(to))
    const out: Point = [along[1], -along[0]]
    const rise = slope === null ? 0 : Math.tan((slope * Math.PI) / 180)
    const at = ([x, y, z]: Place): Point => [x + (out[0] * (sky - z)) / rise, y + (out[1] * (sky - z)) / rise]
    // An upright side stays in its own line at every height.
    const high = slope === null ? [flat(from), flat(to)] as const : [at(from), at(to)] as const
    return { from, to, along, out, rise, thickness, isSloped: slope !== null, high }
  })
  type Edge = (typeof sides)[number]
  const turnTo = (one: Edge, other: Edge, isLast: boolean) => (one.along[0] * other.along[1] - one.along[1] * other.along[0]) * (isLast ? 1 : -1)
  /** Where a slope reaches the sky at the corner that it shares with another side. */
  const endOf = (one: Edge, other: Edge, isLast: boolean): Point =>
    Math.abs(turnTo(one, other, isLast)) < STRAIGHT ? one.high[isLast ? 1 : 0] : crossing(one.high, other.high)
  const wallOf = (one: Edge, other: Edge, isLast: boolean, end: Point): Point[] | null => {
    if (other.thickness === 0 || turnTo(one, other, isLast) < STRAIGHT) return null
    const inner = other.high.map(([x, y]): Point => [x - other.out[0] * other.thickness, y - other.out[1] * other.thickness]) as [Point, Point]
    const base = [flat(one.from), flat(one.to)] as const
    const ring = [base[isLast ? 1 : 0], crossing(base, inner), crossing(one.high, inner), end]
    return isLast ? ring : ring.toReversed()
  }
  const found: Pick<Dug, 'floors' | 'walls'> = { floors: [], walls: [] }
  sides.forEach((side, i) => {
    if (!side.isSloped || sky <= Math.min(side.from[2], side.to[2])) return
    const [before, after] = [sides.at(i - 1)!, sides[(i + 1) % sides.length]!]
    const [start, end] = [endOf(side, before, false), endOf(side, after, true)]
    const [dx, dy] = side.along
    const gain = (side.to[2] - side.from[2]) / Math.hypot(side.to[0] - side.from[0], side.to[1] - side.from[1])
    const [a, b] = [dx * gain + side.out[0] * side.rise, dy * gain + side.out[1] * side.rise]
    const bottom: Plane = [a, b, side.from[2] - a * side.from[0] - b * side.from[1]]
    const [from, to] = [flat(side.from), flat(side.to)]
    const isOpen = (end[0] - start[0]) * dx + (end[1] - start[1]) * dy > 1e-9
    const outer = isOpen ? [from, start, end, to] : [from, crossing([from, start], [to, end]), to]
    found.floors.push({ polygon: { outer, holes: [] }, bottom })
    for (const ring of [wallOf(side, before, false, start), wallOf(side, after, true, end)]) {
      if (ring) found.walls.push({ polygon: { outer: ring, holes: [] }, bottom })
    }
  })
  return found
}

/** Where two lines cross. */
function crossing([[ax, ay], [bx, by]]: readonly [Point, Point], [[cx, cy], [dx, dy]]: readonly [Point, Point]): Point {
  const [ux, uy, vx, vy] = [bx - ax, by - ay, dx - cx, dy - cy]
  const t = ((cx - ax) * vy - (cy - ay) * vx) / (ux * vy - uy * vx)
  return [ax + ux * t, ay + uy * t]
}

const flat = ([x, y]: Place): Point => [x, y]

const unit = (from: Point, to: Point): Point => {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  return [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
}
