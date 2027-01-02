import { capital, quoted } from '../core/french'
import { segmentsOf } from '../core/geometry'
import { flatten } from '../core/path'
import type { Height, Param, Path, Point, Project } from '../core/types'
import { find, heightOf, resolve } from '../core/values'
import { region } from '../draw/region'
import { signedArea, type Polygon } from '../plan/polygon'
import { stationsOf } from '../shapes/ribbon'
import { ARC_GAP } from './constants'
import { heightOn, planeOf } from './plane'
import { crossesItself } from './rings'
import { BEND, slopesOf, type Floor, type Hold, type Rim } from './slopes'
import type { Cut, Dig, GroundQuestion, Place, Plane, Retaining, Side } from './types'

/** Two sides that turn less than this, in radians, have no corner to work out. */
const STRAIGHT = 1e-4

interface Dug {
  floors: Floor[]
  rims: Rim[]
  walls: Floor[]
}

const OPEN: Hold = { thickness: 0, slope: null }

export interface DigReading {
  cuts: Cut[]
  /** Its bottom alone, without the slopes around it. */
  bottom: Floor[]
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
  const holdOf = (side: Side): Hold => {
    if (side.hold === 'wall') return { slope: null, thickness: value(side.thickness, 'thickness', `Quelle est l'épaisseur des murs de soutènement de ${name}, en mètres ?`) }
    if (side.hold === 'slope') return { thickness: 0, slope: value(side.angle, 'angle', `Quelle est la pente des talus de ${name}, en degrés ?`) }
    return OPEN
  }

  const sides = dig.kind === 'well' ? dig.sides : [dig.left, dig.right]
  const holds = sides.map(holdOf)
  const width = dig.kind === 'ramp' ? value(dig.width, 'width', `Quelle est la largeur de ${name}, en mètres ?`) : 0
  const heights = dig.kind === 'well'
    ? [height(dig.bottom, 'bottom', 'le fond')]
    : [height(dig.from, 'from', 'le départ'), height(dig.to, 'to', "l'arrivée")]
  const without = (reason?: string): DigReading =>
    ({ cuts: [], bottom: [], walls: [], questions: [...questions.values()], problems: reason ? [`${capital(name)} n'est pas creusée : ${reason}.`] : [] })
  if (questions.size > 0 || isLevelMissing) return without()
  if (dig.kind === 'well' && sides.length !== dig.outline.points.length) return without(`son contour a ${dig.outline.points.length} côtés, et ${sides.length} disent ce qui retient la terre`)
  if (holds.some(({ slope }) => slope !== null && !(slope > 0 && slope < 90))) return without("la pente d'un talus se mesure depuis l'horizontale, entre 0 et 90 degrés")
  if (holds.some(({ thickness }, i) => sides[i]!.hold === 'wall' && !(thickness > 0))) return without("l'épaisseur d'un mur de soutènement est supérieure à zéro")
  const dug = dig.kind === 'well' ? wellOf(dig.outline, heights[0]!, holds) : rampOf(dig.path, width, heights as [number, number], holds as [Hold, Hold])
  if (typeof dug === 'string') return without(dug)
  const slopes = slopesOf(dug.rims, sky)
  return {
    cuts: [...dug.floors, ...slopes.floors].map((floor) => ({ ...floor, high: Infinity, by: 'dig' })),
    bottom: dug.floors,
    walls: [...dug.walls, ...slopes.walls].map((wall) => ({ dig: dig.id, ...wall })),
    questions: [], problems: [],
  }
}

// ---------------------------------------------------------------- the bottom

/** Or why there is none, in French. */
function wellOf(outline: Path, height: number, holds: readonly Hold[]): Dug | string {
  const parts = segmentsOf(outline, true).flatMap(({ from, to, bulge }, i) => {
    const points = flatten({ points: [from, to], ...(bulge !== 0 && { bulges: { 0: bulge } }) }, false, ARC_GAP)
    return points.slice(1).map((end, k) => ({ from: points[k]!, to: end, hold: holds[i]! }))
  })
  const clear = parts.map(({ from }) => from)
  if (Math.abs(signedArea(clear)) < 1e-9) return "son contour n'entoure aucune surface"
  if (crossesItself(clear)) return 'son contour se croise'
  const sides = (signedArea(clear) < 0 ? parts.reverse().map(({ from, to, hold }) => ({ from: to, to: from, hold })) : parts)
    .map((side) => ({ ...side, along: unit(side.from, side.to) }))

  /** Around each corner, the end of the side before it and the start of the side after it, outside their walls. */
  const corners = sides.map(({ from: [x, y], along: b, hold: { thickness: after } }, i) => {
    const { along: a, hold: { thickness: before } } = sides.at(i - 1)!
    const turn = a[0] * b[1] - a[1] * b[0]
    // At a slight bend, walls that differ would meet far from it.
    const isBend = a[0] * b[0] + a[1] * b[1] > 0 && Math.abs(turn) < Math.sin(BEND) && before !== after
    if (isBend || Math.abs(turn) < STRAIGHT) return [[x + a[1] * before, y - a[0] * before], [x + b[1] * after, y - b[0] * after]] as const
    const corner: Point = [x + (b[0] * before - a[0] * after) / -turn, y + (b[1] * before - a[1] * after) / -turn]
    return [corner, corner] as const
  })
  const outer = sides.map((side, i) => ({ ...side, start: corners[i]![1] as Point, end: corners[(i + 1) % corners.length]![0] as Point }))
  const around = outer.flatMap(({ start, end }, i) => {
    const next = outer[(i + 1) % outer.length]!.start
    return Math.hypot(next[0] - end[0], next[1] - end[1]) < 1e-9 ? [start] : [start, end]
  })

  const bottom: Plane = [0, 0, height]
  const floorsOf = (polygons: readonly Polygon[]) => polygons.map((polygon): Floor => ({ polygon, bottom }))
  const solid = (...ring: Point[]): Polygon => ({ outer: ring, holes: [] })
  const walls = outer.flatMap(({ from, to, start, end, hold }, i) => {
    const next = outer[(i + 1) % outer.length]!
    return [
      ...(hold.thickness > 0 ? [solid(from, start, end, to)] : []),
      // Between the square ends of two walls that differ.
      ...(hold.thickness > 0 && next.hold.thickness > 0 && turnsLeft(to, end, next.start) ? [solid(to, end, next.start)] : []),
    ]
  })
  const isRunning = ({ start, end, along }: (typeof outer)[number]) => (end[0] - start[0]) * along[0] + (end[1] - start[1]) * along[1] > 1e-9
  // In a dent narrower than its walls, they become one.
  const areApart = outer.every(isRunning) && !crossesItself(around)
  const space = solid(...sides.map(({ from }) => from))
  return {
    floors: floorsOf(areApart ? [solid(...around)] : region([space, ...walls])),
    rims: outer.filter(isRunning).map(({ start, end, hold }) => ({ from: [...start, height], to: [...end, height], hold })),
    walls: floorsOf(areApart ? walls : region(walls, [space])),
  }
}

const turnsLeft = ([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 1e-9

/** Or why there is none, in French. */
function rampOf(path: Path, width: number, [from, to]: readonly [number, number], [left, right]: readonly [Hold, Hold]): Dug | string {
  const stations = stationsOf(path, 0, Infinity)
  let length = 0
  const distances = stations.map(({ at: [x, y] }, i) => {
    const before = stations[i - 1]?.at ?? [x, y]
    return (length += Math.hypot(x - before[0], y - before[1]))
  })
  if (length === 0) return "sa ligne n'a aucune longueur"
  if (!(width > 0)) return 'sa largeur est supérieure à zéro'
  const lineAt = (offset: number) => stations.map(({ at: [x, y], left: [nx, ny] }, i): Place =>
    [x + nx * offset, y + ny * offset, from + ((to - from) * distances[i]!) / length])
  const [inner, outer] = [[width / 2, -width / 2], [width / 2 + left.thickness, -width / 2 - right.thickness]].map((offsets) => offsets.map(lineAt)) as [[Place[], Place[]], [Place[], Place[]]]
  const goesOn = (line: readonly Place[]) => line.slice(1).every(([x, y], i) => {
    const [[ax, ay], [[px, py], [qx, qy]]] = [line[i]!, [stations[i]!.at, stations[i + 1]!.at]]
    return (x - ax) * (qx - px) + (y - ay) * (qy - py) > 0
  })
  if (!outer.every(goesOn)) return 'elle tourne trop serré pour sa largeur'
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

const flat = ([x, y]: Place): Point => [x, y]

const unit = (from: Point, to: Point): Point => {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  return [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
}
