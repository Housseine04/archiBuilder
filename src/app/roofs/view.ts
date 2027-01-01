import { middleOf } from '../../edit/plane'
import { sidesOf } from '../../edit/roofs'
import type { Point, Roof } from '../../core/types'
import { boxOf, contains } from '../../plan/polygon'
import type { Spot } from '../../roofs'
import { dot, type Face } from './faces'
import { seenFrom, type Tree } from './hidden'

/** How high one looks from, in degrees over the horizon, and from where at first: the lower right corner of the plan. */
const HIGH = 32
export const START = -58
/** The size of the picture in its own units, and what is left free around the roof. */
export const PICTURE = { width: 340, height: 214, edge: 14 }
const RAD = Math.PI / 180
/** How far under its wall a number stands, and how much a side faces us at least before it has one. */
const UNDER = 9
const FACING = 0.12
/** Around the shapes of a small picture. */
const MARGIN = 4

/** Some faces that are drawn together, and the lines on them. */
export interface Drawn {
  looks: Face['looks']
  of: Face['of']
  /** From 0 in the shade to 1 in the light. */
  light: number
  /** In the units of the picture, y downwards. */
  shapes: Point[][]
  lines: Array<readonly [Point, Point]>
}

/** A roof seen from a direction in plan, in degrees, from the farthest shape to the nearest. Its size stays the same while it turns. */
export function viewOf(tree: Tree | null, faces: readonly Face[], azimuth: number): Drawn[] {
  const [turn, high] = [azimuth * RAD, HIGH * RAD]
  const towards: Spot = [Math.cos(high) * Math.cos(turn), Math.cos(high) * Math.sin(turn), Math.sin(high)]
  const light = unit([towards[0] + 0.9 * Math.sin(turn), towards[1] - 0.9 * Math.cos(turn), towards[2] + 0.5])
  const at = placerOf(faces, azimuth)
  const drawn: Drawn[] = []
  let last = ''
  for (const face of seenFrom(tree, towards)) {
    const plane = `${face.of} ${face.looks} ${[...face.normal, dot(face.normal, face.points[0]!)].map((value) => value.toFixed(3)).join()}`
    if (plane !== last) drawn.push({ looks: face.looks, of: face.of, light: Math.max(0, dot(face.normal, light)), shapes: [], lines: [] })
    last = plane
    const own = drawn.at(-1)!
    const points = face.points.map(at)
    own.shapes.push(points)
    own.lines.push(...points.flatMap((point, i) => (face.lines[i] ? [[point, points[(i + 1) % points.length]!] as const] : [])))
  }
  return drawn
}

/** The sides that one sees, and where their numbers stand: under the wall, where nothing hides them. */
export function numbersOn(drawn: readonly Drawn[], faces: readonly Face[], roof: Roof, azimuth: number): Array<{ side: number; at: Point }> {
  const at = placerOf(faces, azimuth)
  const foot = Math.min(...faces.filter(({ looks }) => looks === 'wall').map(({ points }) => points[0]![2]))
  return sidesOf(roof).flatMap(({ index, from, to, inwards }) => {
    const isSeen = inwards[0] * Math.cos(azimuth * RAD) + inwards[1] * Math.sin(azimuth * RAD) < -FACING
    const [x, y] = at([...middleOf(from, to), foot])
    const place: Point = [x, y + UNDER]
    return isSeen && [null, index].includes(partAt(drawn, place) as number | null) ? [{ side: index, at: place }] : []
  })
}

/** What a small picture shows: the shapes, and a little around them. */
export function frameOf(drawn: readonly Drawn[]): string {
  const { minX, minY, maxX, maxY } = boxOf(drawn.flatMap(({ shapes }) => shapes.flat()))
  return [minX - MARGIN, minY - MARGIN, maxX - minX + 2 * MARGIN, maxY - minY + 2 * MARGIN].map((value) => value.toFixed(1)).join(' ')
}

/** The side or the opening that one sees at a place of the picture. Null beside the roof. */
export const partAt = (drawn: readonly Drawn[], place: Point): Face['of'] =>
  drawn.findLast(({ shapes }) => shapes.some((outer) => contains({ outer, holes: [] }, place)))?.of ?? null

/** Puts a place of the building in the picture. */
function placerOf(faces: readonly Face[], azimuth: number): (spot: Spot) => Point {
  const [turn, high] = [azimuth * RAD, HIGH * RAD]
  const all = faces.flatMap(({ points }) => points)
  const span = (axis: 0 | 1 | 2) => {
    const values = all.map((point) => point[axis])
    return [Math.min(...values), Math.max(...values)] as const
  }
  const [[left, right], [front, back], [low, top]] = [span(0), span(1), span(2)]
  const centre: Point = [(left + right) / 2, (front + back) / 2]
  const radius = Math.max(...all.map(([x, y]) => Math.hypot(x - centre[0], y - centre[1])))
  const { width, height, edge } = PICTURE
  const tall = (top - low) * Math.cos(high) + 2 * radius * Math.sin(high)
  const scale = Math.min((width - 2 * edge) / (2 * radius), (height - 2 * edge) / tall)
  const middle = ((top + low) / 2) * Math.cos(high)
  return ([x, y, z]) => {
    const [dx, dy] = [x - centre[0], y - centre[1]]
    const across = -dx * Math.sin(turn) + dy * Math.cos(turn)
    const up = z * Math.cos(high) - (dx * Math.cos(turn) + dy * Math.sin(turn)) * Math.sin(high)
    return [width / 2 + across * scale, height / 2 - (up - middle) * scale]
  }
}

const unit = (spot: Spot): Spot => {
  const length = Math.hypot(...spot)
  return [spot[0] / length, spot[1] / length, spot[2] / length]
}

/** A hand on the picture: it turns the roof, and it touches a place when it does not move. */
export interface Hold {
  x: number
  azimuth: number
  hasTurned: boolean
}

/** In degrees for each pixel, and how far a hand that touches can slip, in pixels. */
const TURN = 0.55
const SLIP = 6
/** In degrees, for one press on an arrow of the keyboard. */
export const STEP = 15

/** To the right, what is in front goes to the right. */
export function turning(hold: Hold, x: number): { hold: Hold; azimuth: number } {
  const hasTurned = hold.hasTurned || Math.abs(x - hold.x) > SLIP
  return { hold: { ...hold, hasTurned }, azimuth: hasTurned ? wrapped(hold.azimuth - (x - hold.x) * TURN) : hold.azimuth }
}

export const wrapped = (degrees: number) => ((degrees % 360) + 360) % 360
