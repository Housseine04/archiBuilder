import type { Id, Point } from '../core/types'
import type { Polygon } from '../plan/polygon'
import type { Shape } from '../shapes/types'
import { bodyOf, facesOf, type Body, type Edge, type Front, type View } from './faces'
import { meetingOf, pictureOf } from './hidden'
import { ringsOf } from './region'
import { strokesOf, type Stroke } from './outline'
import type { Ink } from './types'

/** A straight line in front of or behind the building: across, height and depth of both ends. */
export type Line3 = readonly [from: Edge['a'], to: Edge['b']]

/** What can be seen of a building in one direction. */
export interface Sight {
  strokes: Stroke[]
  /** Edges of clear glass, drawn over what is seen through it. */
  clear: { from: Point; to: Point; shape: Id }[]
  /** The elements that are seen. */
  shown: Set<Id>
  /** The parts of a line that nothing hides, from one place of the picture to another. */
  visible(a: Edge['a'], b: Edge['b']): [Point, Point][]
}

/** A step in depth larger than this has a stronger line, in metres. */
const STEP = 0.3

/** Drawings show the building, without the linings that only give their colour to the rooms in 3D. */
export const bodiesOf = (shapes: Iterable<Shape>, view: View): Body[] =>
  [...shapes].flatMap((shape) => shape.pieces.flatMap((piece) => (piece.role === 'lining' ? [] : [bodyOf(shape, piece, view)])))

/** The ground below level 0,00 between two places, down to under everything there is. */
export function groundUnder(bodies: readonly Body[]): { from: number; to: number; between(from: number, to: number): Polygon } {
  let [from, to, low] = [Infinity, -Infinity, 0]
  for (const { points } of bodies) {
    for (let i = 0; i < points.length; i += 3) {
      from = Math.min(from, points[i]!)
      to = Math.max(to, points[i]!)
      low = Math.min(low, points[i + 1]!)
    }
  }
  const bottom = low - 1
  return {
    from: from - 1, to: to + 1,
    between: (left, right) => ({ outer: [[left, bottom], [right, bottom], [right, 0], [left, 0]], holes: [] }),
  }
}

/** Removes what is hidden. `screens` hide the building and have no lines of their own, and nothing nearer than `from` is there. */
export function sightOf(bodies: readonly Body[], screens: { fronts: Front[]; edges: readonly Line3[] }, from = -Infinity): Sight {
  const behind = bodies.filter(({ points }) => points.some((value, i) => i % 3 === 2 && value > from))
  const seen = new Map(behind.filter(({ isClear }) => !isClear).map((body) => [body, facesOf(body)]))
  const picture = pictureOf([...screens.fronts, ...[...seen.values()].flatMap(({ fronts }) => fronts)], from)
  const visible = (edges: readonly Edge[]) => edges.flatMap((edge) => picture.visible(edge))
  const lines = visible([...screens.edges.map(([a, b]) => ({ body: SCREEN, a, b })), ...[...seen.values()].flatMap(({ edges }) => edges)])
  // Where two volumes pass through each other, their meeting line is an edge of neither.
  const meetings = [...picture.pierced].flatMap(([one, through]) => [...through].flatMap((two) =>
    (seen.get(one)?.fronts ?? []).flatMap((front) => (seen.get(two)?.fronts ?? []).flatMap((other) => meetingOf(front, other) ?? []))))
  const strokes = strokesOf([...lines, ...visible(meetings)], picture)
  const clear = behind.filter(({ isClear }) => isClear).flatMap((body) => facesOf(body).edges.flatMap((edge) =>
    picture.visible(edge).map(([start, end]) => ({ from: start, to: end, shape: body.shape }))))
  const shown = new Set([
    ...strokes.flatMap(({ left, right }) => [left, right].flatMap((side) => (side ? [side.front.body.shape] : []))),
    ...clear.map(({ shape }) => shape),
  ])
  return { strokes, clear, shown, visible: (a, b) => picture.visible({ body: SCREEN, a, b }) }
}

/** The surface in front of a line: the one that the line belongs to. Null when the line only borders a screen. */
export function ownerOf({ left, right }: Stroke): Body | null {
  const front = !left ? right : !right ? left : left.depth <= right.depth ? left : right
  return front && front.front.body.look.type !== 'screen' ? front.front.body : null
}

export function inkOf({ left, right }: Stroke, owner: Body): Ink {
  if (owner.look.role === 'furniture') return 'furniture'
  // One sees far between the two leaves of a door, and their joint is still a thin line.
  if (owner.look.role === 'rail' || owner.look.role === 'leaf') return 'far-edge'
  return !left || !right || Math.abs(left.depth - right.depth) > STEP ? 'edge' : 'far-edge'
}

/** Stands for what is not a part of the building. */
const SCREEN: Body = { look: { key: 'screen', role: 'layer', type: 'screen', finish: null }, shape: '', points: new Float64Array(), indices: [], isClear: false }

/** An upright surface square to the view that hides what is behind it. */
export function screenOf(polygon: Polygon, depth: number): Front[] {
  return bandsOf(polygon).flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]] as const).filter((corners) => area(corners) > 1e-12).map((corners) => ({
    body: SCREEN, u: [corners[0][0], corners[1][0], corners[2][0]], v: [corners[0][1], corners[1][1], corners[2][1]],
    du: 0, dv: 0, d: depth, near: depth, far: depth,
  }))
}

const area = ([a, b, c]: readonly [Point, Point, Point]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

/** Cuts a polygon at the height of each of its corners: every part has a flat bottom and a flat top. */
function bandsOf(polygon: Polygon): [Point, Point, Point, Point][] {
  const sides = ringsOf(polygon).flatMap((ring) => ring.map((from, i) => [from, ring[(i + 1) % ring.length]!] as const))
  const heights = [...new Set(sides.map(([[, v]]) => v))].sort((a, b) => a - b)
  return heights.slice(1).flatMap((top, i) => {
    const low = heights[i]!
    const middle = (low + top) / 2
    const crossing = sides.filter(([a, b]) => a[1] > middle !== b[1] > middle).map(([a, b]) => {
      const at = (v: number) => a[0] + ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1])
      return { low: at(low), middle: at(middle), top: at(top) }
    }).sort((a, b) => a.middle - b.middle)
    return crossing.flatMap((left, k): [Point, Point, Point, Point][] => {
      const right = crossing[k + 1]
      return k % 2 === 0 && right ? [[[left.low, low], [right.low, low], [right.top, top], [left.top, top]]] : []
    })
  })
}
