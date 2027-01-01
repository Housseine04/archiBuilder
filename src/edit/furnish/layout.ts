import type { Id, Item, Point } from '../../core/types'
import { boxOf, contains, distanceTo } from '../../plan/polygon'
import { dot, from, gap, leftOf, minus, ofAngle, plus, times, wholeTurn } from '../plane'
import type { Area, Group } from './groups'
import { PASSAGE, UNEVEN } from './measures'
import { isInside, isOn, middle, overlap, rectangle, type Shape } from './shapes'
import type { Side, Space } from './space'
import { groundOf, partsIn, partsOf, without, type Ground } from './walk'

/** A group at a place of the room. */
export interface Place {
  group: Group
  at: Point
  rotation: number
  side: Side | null
  items: Array<Pick<Item, 'model' | 'variant' | 'at' | 'rotation'>>
  /** What takes room on the floor. Rugs are left out. */
  solids: Shape[]
  rugs: Shape[]
  uses: Shape[]
  middle: Point
  /** To the next thing on each side along the wall. In the open, both say how far the place is from the middle of the free floor. */
  left: number
  right: number
}

export interface Option {
  group: Group
  stands: 'wall' | 'open'
  /** How much this group is wanted. A larger one is worth more. */
  value: number
  /** How well it stands there. Null refuses the place. */
  judge?(place: Place, layout: Layout): number | null
}

/** One thing that the room needs. The best of its options is taken, or none. */
export interface Step {
  /** Left out when one of these is in the room already. */
  gives: readonly Id[]
  options: readonly Option[]
}

export interface Layout {
  space: Space
  places: readonly Place[]
  ground: Ground
  score: number
}

/** How many unfinished layouts are compared, and how many places are tried in each of them. */
const KEPT = 8
const TRIED = 5
/** So that a bathtub does not hide what a shower would leave room for. */
const TRIED_OF_ONE_KIND = 3
/** After this many places of a group that cannot be walked around, the others are not better. */
const MOST_REFUSED = 5
/** Two places this close count as the same one. In metres. */
const SAME_PLACE = 0.6
/** An empty wall of this length is worth keeping, and how much. */
const FREE_WALL = { length: 1.5, value: 0.9 }

/** Furnishes a room step by step, and keeps the best of several layouts. The same room always gives the same one. */
export function arrange(space: Space, steps: readonly Step[], passage: number = PASSAGE.least): Layout {
  const ground = groundOf(space, passage)
  const reach = reachOf(space, ground)
  let layouts: Layout[] = [{ space, places: [], ground, score: 0 }]
  for (const { gives, options } of steps) {
    if (gives.some((model) => space.models.has(model))) continue
    const fitting: Fitting = new Map()
    layouts = layouts.flatMap((layout) => [layout, ...added(layout, options, fitting, reach, passage)])
      .map((layout) => ({ layout, total: layout.score + (keepsWall(layout) ? FREE_WALL.value : 0) }))
      .sort((a, b) => b.total - a.total).slice(0, KEPT).map(({ layout }) => layout)
  }
  return layouts[0]!
}

interface Rated {
  place: Place
  score: number
}

function added(layout: Layout, options: readonly Option[], fitting: Fitting, reach: Reach, passage: number): Layout[] {
  const refused = new Map<Group, number>()
  const rated = options.flatMap((option, i) => placesFor(layout, option, `${i}`, fitting).flatMap((place): Rated[] => {
    const quality = option.judge ? option.judge(place, layout) : 0
    return quality === null ? [] : [{ place, score: option.value + quality + manners(place, layout) }]
  })).sort((a, b) => b.score - a.score)
  const found: Layout[] = []
  const taken: Place[] = []
  for (const { place, score } of rated) {
    if (found.length === TRIED) break
    const misses = refused.get(place.group) ?? 0
    if (misses === MOST_REFUSED) continue
    const kind = place.items[0]!.model
    if (taken.some((other) => other.rotation === place.rotation && gap(other.middle, place.middle) < SAME_PLACE)) continue
    if (taken.filter((other) => other.items[0]!.model === kind).length === TRIED_OF_ONE_KIND) continue
    const ground = without(layout.ground, place.solids, passage)
    const places = [...layout.places, place]
    if (!reach(ground, places)) {
      refused.set(place.group, misses + 1)
      continue
    }
    taken.push(place)
    found.push({ ...layout, places, ground, score: layout.score + score })
  }
  return found
}

// ---------------------------------------------------------------- what every piece respects

/** What is the same for all furniture: not in the way of who comes in, and in line with something. */
function manners({ side, solids, left, right }: Place, { space }: Layout): number {
  const inSight = space.ways.some(({ isDoor, sight }) => isDoor && solids.some((solid) => overlap(solid, sight)))
  if (!side) return (inSight ? -0.4 : 0) - 0.5 * left
  const near = Math.min(left, right)
  const isNeat = near < 0.08 || Math.abs(left - right) < 0.06
  return (inSight ? -0.8 : 0) + (isNeat ? 0.3 : near < 0.5 ? -0.3 : 0)
}

/** Whether a long wall stays without furniture. */
function keepsWall({ space, places }: Layout): boolean {
  const solids = [...space.solids, ...places.flatMap((place) => place.solids)]
  return space.sides.some((side) => side.length >= FREE_WALL.length
    && !solids.some((solid) => overlap(solid, rectangle(from(from(side.from, side.along, side.length / 2), side.into, 0.25), side.length - 1.3, 0.5, side.rotation))))
}

type Reach = (ground: Ground, places: readonly Place[]) => boolean

/** One can walk from every way in to the others, and to everything that is used. */
function reachOf({ ways }: Space, empty: Ground): Reach {
  const before = partsOf(empty)
  // Ways that are apart in the empty room stay apart: furniture is not to blame.
  const starts = ways.flatMap(({ step }) => {
    const [part] = partsIn(empty, before, step)
    return part === undefined ? [] : [{ step, part }]
  })
  return (ground, places) => {
    const parts = partsOf(ground)
    const reached = new Map<number, Set<number>>()
    for (const { step, part } of starts) {
      const now = partsIn(ground, parts, step)
      const known = reached.get(part)
      const common = known ? new Set([...known].filter((one) => now.has(one))) : now
      if (common.size === 0) return false
      reached.set(part, common)
    }
    const uses = places.flatMap((place) => place.uses.map((use) => partsIn(ground, parts, use)))
    if (reached.size > 0) return uses.every((use) => [...reached.values()].some((way) => [...use].some((one) => way.has(one))))
    // Without any way in, one walks at least from one piece to another.
    return uses.length === 0 || [...uses[0]!].some((one) => uses.every((use) => use.has(one)))
  }
}

// ---------------------------------------------------------------- places

/** What fits in the room before anything else is added. The same places are tried in every layout. */
type Fitting = Map<string, Place | null>

function placesFor(layout: Layout, { group, stands }: Option, name: string, fitting: Fitting): Place[] {
  const spots = stands === 'wall' ? layout.space.sides.flatMap((side, i) => alongWall(layout, side, `${name} ${i}`, group)) : inTheOpen(layout, name)
  return spots.flatMap((spot) => {
    let place = fitting.get(spot.key)
    if (place === undefined) {
      const at = spot.at()
      place = at && placeAt(group, at, spot)
      if (place && !fitsRoom(layout.space, place)) place = null
      fitting.set(spot.key, place)
    }
    return place && fitsBeside(layout, place) ? [{ ...place, left: spot.left, right: spot.right }] : []
  })
}

const isRug = ({ model }: { model: Id }) => model === 'rug'

function placeAt(group: Group, at: Point, { rotation, side, left, right }: Spot): Place {
  const box = extentOf(group)
  const [across, up] = [ofAngle(rotation), leftOf(ofAngle(rotation))]
  const placeOf = (x: number, y: number): Point => [at[0] + across[0] * x + up[0] * y, at[1] + across[1] * x + up[1] * y]
  const shapeOf = ({ x, y, width, depth, turn = 0 }: Area & { turn?: number }) => rectangle(placeOf(x, y), width, depth, rotation + turn)
  return {
    group, at, rotation, side, left, right,
    items: group.parts.map(({ model, variant, x, y, turn }) => ({ model, ...(variant && { variant }), at: placeOf(x, y), rotation: wholeTurn(rotation + turn) })),
    solids: (group.solids ?? group.parts.filter((part) => !isRug(part))).map(shapeOf),
    rugs: group.parts.filter(isRug).map(shapeOf),
    uses: group.uses.map(shapeOf),
    middle: placeOf((box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2),
  }
}

const meets = (shape: Shape, others: readonly Shape[]) => others.some((other) => overlap(shape, other))

function fitsRoom(space: Space, { group, solids, rugs, uses }: Place): boolean {
  const { floor, voids, windows, clear } = space
  const isOnFloor = (shape: Shape) => isInside(floor, shape) && !voids.some((hole) => isOn(hole, shape))
  const heights = group.parts.filter((part) => !isRug(part)).map(({ height }) => height)
  return solids.every((solid, i) => !meets(solid, clear) && !meets(solid, space.solids) && isOnFloor(solid) && space.isOwn(middle(solid))
      && windows.every(({ shape, sill }) => (heights[i] ?? heights[0]!) <= sill || !overlap(solid, shape)))
    && uses.every((use) => !meets(use, space.solids) && isOnFloor(use))
    && rugs.every((rug) => !meets(rug, clear) && !meets(rug, space.solids) && isOnFloor(rug))
}

const fitsBeside = ({ places }: Layout, { solids, rugs, uses }: Place): boolean => places.every((place) =>
  solids.every((solid) => !meets(solid, place.solids) && !meets(solid, place.uses) && !meets(solid, place.rugs))
  && uses.every((use) => !meets(use, place.solids)) && rugs.every((rug) => !meets(rug, place.solids)))

const extentOf = (group: Group) => boxOf(group.parts.flatMap(({ x, y, width, depth, turn }) => [...rectangle([x, y], width, depth, turn)]))

interface Spot {
  /** The same for the same place. */
  key: string
  /** Null where the wall behind is missing. */
  at(): Point | null
  rotation: number
  side: Side | null
  left: number
  right: number
}

/** Between two places that are tried when nothing else gives one, in metres. */
const EVERY = { wall: 0.3, open: 0.5 }

/** Against a wall: in its corners, against what stands there, beside its openings, in the middle between them, and here and there. */
function alongWall({ space, places }: Layout, side: Side, name: string, group: Group): Spot[] {
  const box = extentOf(group)
  const deep = -box.minY
  const near = [...space.solids, ...places.flatMap((place) => place.solids)].flatMap((solid) => {
    const ways = solid.map((corner) => minus(corner, side.from))
    const along = ways.map((way) => dot(way, side.along))
    return Math.min(...ways.map((way) => dot(way, side.into))) < deep ? [Math.min(...along), Math.max(...along)] : []
  })
  const ends = [0, side.length, ...side.openings.flatMap(({ from, to }) => [from, to]), ...near].filter((at) => at >= 0 && at <= side.length).sort((a, b) => a - b)
  const air = space.gap
  const starts = new Map<number, Pick<Spot, 'left' | 'right'>>()
  /** Lays what is between two distances of the group along the wall, from a place on it. */
  const lay = (from: number, to: number, start: number) => {
    const at = Math.round((start - from) * 1000) / 1000
    if (starts.has(at)) return
    const before = ends.findLast((end) => end <= start + 0.001) ?? 0
    const after = ends.find((end) => end >= start + to - from - 0.001) ?? side.length
    starts.set(at, { left: Math.max(0, start - before), right: Math.max(0, after - start - to + from) })
  }
  // With the items in the corner, or with the floor at their side.
  const [from0, to0] = [Math.min(box.minX, ...group.uses.map(({ x, width }) => x - width / 2)), Math.max(box.maxX, ...group.uses.map(({ x, width }) => x + width / 2))]
  for (const [from, to] of [[box.minX, box.maxX], [from0, to0]] as const) {
    const width = to - from
    for (const [i, end] of ends.entries()) {
      lay(from, to, end + air)
      lay(from, to, end - width - air)
      for (const next of ends.slice(i + 1)) if (next - end >= width) lay(from, to, (end + next - width) / 2)
    }
    for (let start = -width / 2; start < side.length - width / 2; start += EVERY.wall) lay(from, to, start)
  }
  const rotation = wholeTurn(side.rotation)
  return [...starts].map(([start, { left, right }]) => ({
    key: `${name} ${start}`, rotation, side, left, right, at: () => againstWall(space, side, start, start + box.minX, start + box.maxX),
  }))
}

/** Where an item stands against a side that it covers from `first` to `last`. */
function againstWall({ floor, gap: air }: Space, side: Side, start: number, first: number, last: number): Point | null {
  if (first + last < 0 || first + last > 2 * side.length) return null
  // An uneven or curved wall comes forward somewhere behind the item.
  let forward = 0
  for (const ring of [floor.outer, ...floor.holes]) for (const [i, corner] of ring.entries()) {
    const depth = depthOf(side, corner, ring[i + 1 === ring.length ? 0 : i + 1]!, first, last)
    if (depth <= UNEVEN) forward = Math.max(forward, depth)
  }
  const at = from(from(side.from, side.along, start), side.into, air + forward)
  const isBacked = [0.02, 0.25, 0.5, 0.75, 0.98].every((part) =>
    distanceTo(floor, from(from(side.from, side.along, first + (last - first) * part), side.into, air + forward + 0.001), times(side.into, -1)) <= UNEVEN + air + 0.05)
  return isBacked ? at : null
}

/** How far an edge comes into the room between two distances along a side. */
function depthOf({ from: start, along, into }: Side, a: Point, b: Point, first: number, last: number): number {
  const [p, q] = [minus(a, start), minus(b, start)]
  const [x1, x2] = [dot(p, along), dot(q, along)]
  const [low, high] = [Math.max(first, Math.min(x1, x2)), Math.min(last, Math.max(x1, x2))]
  if (high - low < 0.001) return 0
  const [y1, y2] = [dot(p, into), dot(q, into)]
  const slope = (y2 - y1) / (x2 - x1)
  return Math.max(0, y1 + (low - x1) * slope, y1 + (high - x1) * slope)
}

/** In the open: in the middle of the floor that is free around a place, along the room or across it. What stands there is the same on both sides. */
function inTheOpen({ space, places }: Layout, name: string): Spot[] {
  const solids = [...space.solids, ...places.flatMap((place) => place.solids)].map((solid) => ({ outer: [...solid], holes: [] }))
  const { minX, minY, maxX, maxY } = boxOf(space.floor.outer)
  const turns = [0, 90].map((turn) => wholeTurn(space.rotation + turn))
  const spots = new Map<string, Spot>()
  const add = (at: Point, rotation: number, off: number) => {
    const key = `${name} ${at[0].toFixed(3)} ${at[1].toFixed(3)} ${rotation}`
    if (!spots.has(key)) spots.set(key, { key, at: () => at, rotation, side: null, left: off, right: off })
  }
  const reach = (at: Point, direction: Point) => Math.min(...[space.floor, ...solids, ...space.voids].map((shape) => distanceTo(shape, at, direction)))
  for (let x = minX + EVERY.open / 2; x < maxX; x += EVERY.open) {
    for (let y = minY + EVERY.open / 2; y < maxY; y += EVERY.open) {
      if (!contains(space.floor, [x, y])) continue
      let centred: Point = [x, y]
      for (const way of [ofAngle(space.rotation), leftOf(ofAngle(space.rotation))]) centred = from(centred, way, (reach(centred, way) - reach(centred, times(way, -1))) / 2)
      const off = gap(centred, [x, y])
      for (const rotation of turns) {
        add(centred, rotation, 0)
        add([x, y], rotation, off)
      }
    }
  }
  return [...spots.values()]
}
