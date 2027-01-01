import type { Id, Point } from '../core/types'
import type { Front } from '../draw/faces'
import type { Seen as Side } from '../draw/outline'
import { sightOf, type Line3 } from '../draw/sight'
import type { Shape } from '../shapes/types'
import { bodySeen, fromAfar, type Eye, type Place, type Volume } from './eye'
import type { Floor } from './land'
import type { Weight } from './tools'

/** One flat surface of the building or of the ground, whatever is in front of it. */
export interface Plane {
  /** Length 1, towards the outside. */
  normal: Place
  /** `normal · place` is the same for every place of it. */
  offset: number
  look: string
  role: Volume['role']
  type: Volume['type'] | 'ground'
  finish: Id | null
  /** The elements that share it: a wall goes on over several storeys. */
  shapes: Set<Id>
}

/** What is seen of a surface, in metres of the picture. Filled with the even-odd rule. */
export interface SeenPlane {
  plane: Plane
  rings: Point[][]
}

/** A line of the picture, as long as the hand can draw it in one movement. */
export interface SeenLine {
  points: Point[]
  weight: Weight
  /** The surface in front. */
  owner: Plane
}

export interface View {
  eye: Eye
  lines: SeenLine[]
  planes: SeenPlane[]
  /** The parts of a line between two places that nothing hides. */
  visible(a: Place, b: Place): [Point, Point][]
}

/** Volumes on a ground, ready to be looked at from anywhere, by someone or by the sun. */
export interface Scene {
  /** Nothing nearer than `from` is there: a section looks from its plane. */
  seen(eye: Eye, from?: number): View
  /**
   * The parts of each surface that the light reaches, as seen by an eye. Light comes from `sun`, a direction of length 1 towards it.
   * Only the elements `among` these give shade, when they are given.
   */
  lit(sun: Place, eye: Eye, among?: ReadonlySet<Id>): (plane: Plane) => Point[][]
}

/** Two surfaces this close are the same one: the differences come from rounding. */
const SAME = { turn: 0.004, offset: 0.006 }
/** A larger step in depth has a stronger line, and a much larger one is an outline. In metres. */
const STEP = 0.25
const OUTLINE = 2.5
/** Lines that turn less are one movement of the hand, and short ones that turn a little belong to a curve. */
const STRAIGHT = Math.cos((0.6 * Math.PI) / 180)
const ROUND = { turn: Math.cos((16 * Math.PI) / 180), most: 0.7 }

/** The ground has a line where it turns more than this: along what is dug, and not where the land rolls. */
const CREASE = Math.cos((20 * Math.PI) / 180)

const dot = (a: Place, b: Place) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** `floor` is the part of the ground that is drawn. */
export function sceneOf(volumes: readonly Volume[], floor: Floor = { volumes: [], ring: [] }): Scene {
  const planes = new Map<string, Plane[]>()
  const all = [...volumes, ...floor.volumes]
  const isLimit = ({ normal, offset }: Plane) => floor.ring.some(([x, y], i) => {
    const [nx, ny] = floor.ring[(i + 1) % floor.ring.length]!
    return [[x, y], [nx, ny]].every(([px, py]) => Math.abs(normal[0] * px! + normal[1] * py! - offset) < SAME.offset)
  })
  const isCrease = (a: Plane, b: Plane) => dot(a.normal, b.normal) < CREASE && !isLimit(a) && !isLimit(b)

  function planeOf({ body, u, v, du, dv, d }: Front, { back }: Eye): Plane {
    const [a, b, c] = [0, 1, 2].map((i) => back([u[i]!, v[i]!, du * u[i]! + dv * v[i]! + d])) as [Place, Place, Place]
    const [p, q] = [minus(b, a), minus(c, a)]
    const across: Place = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
    const sight = minus(back([u[0]!, v[0]!, du * u[0]! + dv * v[0]! + d + 1]), a)
    const size = Math.hypot(...across) * (dot(across, sight) > 0 ? -1 : 1) || 1
    const normal: Place = [across[0] / size, across[1] / size, across[2] / size]
    const offset = dot(normal, a)
    const { look, shape } = body
    const own = planes.get(look.key) ?? []
    const found = own.find((one) => Math.abs(one.offset - offset) < SAME.offset && Math.hypot(...minus(one.normal, normal)) < SAME.turn)
    if (found) {
      found.shapes.add(shape)
      return found
    }
    const made: Plane = { normal, offset, look: look.key, role: look.role, type: look.key === 'ground' ? 'ground' : look.type as Volume['type'], finish: look.finish, shapes: new Set([shape]) }
    planes.set(look.key, [...own, made])
    return made
  }

  function look(eye: Eye, shown: readonly Volume[], from?: number) {
    const sight = sightOf(shown.flatMap((volume) => bodySeen(eye, volume) ?? []), { fronts: [], edges: floor.volumes.flatMap((volume) => sidesSeen(eye, volume)) }, from)
    const known = new Map<Front, Plane>()
    const planeAt = (side: Side | null) => {
      if (!side) return null
      const plane = known.get(side.front) ?? planeOf(side.front, eye)
      known.set(side.front, plane)
      return plane
    }
    const edges = new Map<Plane, [Point, Point][]>()
    const add = (plane: Plane | null, from: Point, to: Point) => {
      if (!plane) return
      const list = edges.get(plane)
      if (list) list.push([from, to])
      else edges.set(plane, [[from, to]])
    }
    const borders = sight.strokes.map(({ from, to, left, right }) => {
      const [a, b] = [planeAt(left), planeAt(right)]
      if (a !== b) {
        add(a, from, to)
        add(b, to, from)
      }
      return { from, to, left, right, a, b }
    })
    return { sight, borders, edges }
  }

  return {
    seen(eye, start) {
      const { sight, borders, edges } = look(eye, all, start)
      const gap = ({ from, to }: { from: Point; to: Point }, left: Side, right: Side) => {
        const [u, v] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]
        return Math.hypot(...minus(eye.back([u, v, left.depth]), eye.back([u, v, right.depth])))
      }
      const lines = borders.flatMap((border): SeenLine[] => {
        const { from, to, left, right, a, b } = border
        const step = left && right ? gap(border, left, right) : Infinity
        const meetsGround = (a?.type === 'ground' || b?.type === 'ground') && step < STEP
        const owner = !a ? b : !b ? a : meetsGround ? (a.type === 'ground' ? b : a) : left!.depth <= right!.depth ? a : b
        if (!owner || a === b) return []
        if (owner.type === 'ground') {
          // The edge of the ground is only where the drawing stops.
          return a?.type === b?.type && (step > STEP || isCrease(a!, b!)) ? [{ points: [from, to], weight: step > STEP ? 'edge' : 'fold', owner }] : []
        }
        // The parts of a window are too thin for the pen.
        if (a?.type === 'opening' && b?.type === 'opening' && step < STEP) return []
        // Through the slit between two leaves one sees far into the building.
        const weight = owner.role === 'leaf' ? 'fold' : step > OUTLINE ? 'profile' : step > STEP || meetsGround ? 'edge' : 'fold'
        return [{ points: [from, to], weight, owner }]
      })
      return {
        eye, lines: joined(lines),
        planes: [...edges].map(([plane, own]) => ({ plane, rings: chained(own) })),
        visible(from, to) {
          const [a, b] = [eye.see(from), eye.see(to)]
          return a && b ? sight.visible(a, b) : []
        },
      }
    },
    lit(sun, eye, among) {
      const towards = (Math.atan2(-sun[1], -sun[0]) * 180) / Math.PI
      const light = fromAfar(towards, (Math.asin(sun[2]) * 180) / Math.PI)
      // The frames of the windows are too thin to give a shade that one draws, and nothing is shaded behind the glass.
      const { edges } = look(light, all.filter(({ id, role, look: kind }) => role !== 'frame' && role !== 'glass' && (!among || among.has(id) || kind === 'ground')))
      return (plane) => {
        const against = dot(plane.normal, light.ahead)
        // A surface turned away from the sun is in its own shade.
        if (against > -1e-3) return []
        const onPlane = ([u, v]: Point): Point[] => {
          const start = light.back([u, v, 0])
          const depth = (plane.offset - dot(plane.normal, start)) / against
          const seen = eye.see(light.back([u, v, depth]))
          return seen ? [[seen[0], seen[1]]] : []
        }
        return chained(edges.get(plane) ?? []).map((ring) => ring.flatMap(onPlane))
      }
    },
  }
}

/** The sides of every triangle of the land: where it bends too little for an edge, one part of it ends and another begins all the same. */
function sidesSeen({ see }: Eye, { positions, indices }: Volume): Line3[] {
  const at = (i: number) => see([positions[3 * i]!, positions[3 * i + 1]!, positions[3 * i + 2]!])
  return Array.from(indices).flatMap((from, i): Line3[] => {
    const to = indices[i % 3 === 2 ? i - 2 : i + 1]!
    const [a, b] = from < to ? [at(from), at(to)] : []
    return a && b ? [[a, b]] : []
  })
}

const minus = (a: Place, b: Place): Place => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]

/** Rings from sides in any order. */
function chained(sides: readonly [Point, Point][]): Point[][] {
  const next = new Map<Point, Point[]>()
  for (const [from, to] of sides) {
    const list = next.get(from)
    if (list) list.push(to)
    else next.set(from, [to])
  }
  const rings: Point[][] = []
  for (const [start, list] of next) {
    while (list.length > 0) {
      const ring = [start]
      for (let at = list.pop()!; at !== start;) {
        ring.push(at)
        const after = next.get(at)?.pop()
        if (!after) break
        at = after
      }
      const corners = ring.filter((point, i) => !isStraight(ring.at(i - 1)!, point, ring[(i + 1) % ring.length]!))
      if (corners.length > 2) rings.push(corners)
    }
  }
  return rings
}

const isStraight = ([ax, ay]: Point, [x, y]: Point, [bx, by]: Point) => Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) < 1e-9

const WEIGHTS: Weight[] = ['cut', 'profile', 'edge', 'fold', 'thin', 'ghost']
/** The heaviest weight that this part of a line has is the weight of the whole. */
const ENOUGH = 0.3

/** Pieces that follow each other, drawn in one movement. */
function joined(pieces: readonly SeenLine[]): SeenLine[] {
  const around = new Map<Point, number[]>()
  pieces.forEach(({ points: [from, to] }, i) => {
    for (const end of [from!, to!]) around.set(end, [...(around.get(end) ?? []), i])
  })
  const isUsed = new Uint8Array(pieces.length)
  const lengthOf = ({ points: [a, b] }: SeenLine) => Math.hypot(b![0] - a![0], b![1] - a![1])

  /** The next piece after one that arrives at a place. */
  function after(i: number, end: Point): { i: number; end: Point } | null {
    const start = other(pieces[i]!, end)
    const own = lengthOf(pieces[i]!)
    let best: { i: number; end: Point } | null = null
    let most = ROUND.turn
    for (const k of around.get(end)!) {
      if (isUsed[k] || k === i) continue
      const [next, length] = [other(pieces[k]!, end), lengthOf(pieces[k]!)]
      const turn = ((end[0] - start[0]) * (next[0] - end[0]) + (end[1] - start[1]) * (next[1] - end[1])) / (own * length)
      if (turn <= most || (turn < STRAIGHT && Math.max(own, length) > ROUND.most)) continue
      most = turn
      best = { i: k, end: next }
    }
    return best
  }

  return pieces.flatMap((piece, i): SeenLine[] => {
    if (isUsed[i]) return []
    isUsed[i] = 1
    const all = [piece]
    const grow = (points: Point[]) => {
      for (let step = after(i, points.at(-1)!); step; step = after(step.i, step.end)) {
        isUsed[step.i] = 1
        all.push(pieces[step.i]!)
        points.push(step.end)
      }
      return points
    }
    const [from, to] = piece.points as [Point, Point]
    const points = [...grow([from, to]).reverse(), ...grow([to, from]).slice(2)]
    const whole = all.reduce((total, one) => total + lengthOf(one), 0)
    let sum = 0
    const weight = WEIGHTS.find((one) => (sum += all.filter((part) => part.weight === one).reduce((total, part) => total + lengthOf(part), 0)) >= whole * ENOUGH)!
    return [{ points: points.filter((point, k) => k === 0 || k === points.length - 1 || !isStraight(points[k - 1]!, point, points[k + 1]!)), weight, owner: piece.owner }]
  })
}

const other = ({ points }: SeenLine, end: Point): Point => (points[0] === end ? points[1]! : points[0]!)

/** The parts of a building that a croquis draws as volumes. Railings are lines, and furniture and foundations are left out. */
export function volumesOf(shapes: Iterable<Shape>): Volume[] {
  return [...shapes].flatMap(({ id, type, pieces }) => {
    if (type === 'item' || type === 'footing') return []
    return pieces.flatMap((piece): Volume[] => {
      const { role, finish } = piece
      if (role === 'lining' || (type === 'railing' && role !== 'body')) return []
      const kind = type === 'opening' ? role : 'solid'
      return [{ ...piece, id, type, look: `${kind} ${finish ?? ''}` }]
    })
  })
}
