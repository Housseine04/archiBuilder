import { decimal, squareMetres } from '../core/french'
import type { Point, Room } from '../core/types'
import type { Polygon } from '../plan'
import { boxOf, contains, gapToRing } from '../plan/polygon'
import { topsOfArcs } from './bows'
import { chain, figureOf, SMALLEST } from './chain'
import { uncovered } from './clip'
import { printed } from './figures'
import { settingsOf, settle, type Row } from './label'
import type { Look } from './look'
import { grown, line, moved, words, type Box } from './paper'
import { bestPlace, fits, groundOf, placesIn, WEIGHT, type Ground } from './place'
import { partsOf, ringsOf } from './region'
import { LINE, listBeside, type Around } from './room-key'
import { textWidth } from './text'
import type { Mark, Spot } from './types'

/** On paper, in millimetres. */
const STEP = 1
/** How far the name of a room without known limits may go from where the architect named it. */
const OPEN = 25
/** From this cost on, a name is easier to read beside the building. */
const TOO_COVERED = 60
/** From a wall to the dimension that runs along it. Its figure stands on one side of it: on the other one it may go nearer in a small room. */
const FROM_WALL = 5
const NEAREST = 2.5
/** From one line that is tried to the next, and twice as much in a room deeper than this: it has enough lines. */
const APART = 0.5
const DEEP = 30
/** What a dimension keeps free on each side of its figure, with the stroke that ends it, for letters of the usual size. */
const BESIDE = 1.6
/** How many directions of the sides of a room are tried, when nothing is measured along the first ones. */
const DIRECTIONS = 3
/** What a dimension of a room may cross: a few light lines, but neither a text nor a wall. Furniture is never crossed: at most the line goes on behind it. */
const TOO_HEAVY = 24
/** What is seen of a dimension at each of its ends before it goes behind furniture. */
const SEEN = 2
/** What the stroke at the end of a dimension takes on each side, for letters of the usual size. */
const END = 0.8
/** Where the figure of a dimension stands when the middle is taken, as a part of the length away from it. */
const ASIDE = [-0.12, 0.12, -0.24, 0.24, -0.36, 0.36]
/** More places for it, where a small or a furnished room has only a few white gaps: 0, 0.04, -0.04, 0.08… */
const ANYWHERE = Array.from({ length: 21 }, (_, i) => Math.ceil(i / 2) * (i % 2 === 0 ? -0.04 : 0.04))
/** How a dimension is drawn, from the clearest to the last one: over the steps of a stair or the leaf of a door where nothing else is left. */
const WAYS = [
  { places: [0], isBehind: false, under: FROM_WALL, isAcross: false },
  { places: ASIDE, isBehind: false, under: FROM_WALL, isAcross: false },
  { places: ANYWHERE, isBehind: false, under: NEAREST, isAcross: false },
  { places: ANYWHERE, isBehind: true, under: NEAREST, isAcross: false },
  { places: ANYWHERE, isBehind: true, under: NEAREST, isAcross: true },
]
/** A size of a room is one of its longest: a length under this part of the longest one is the size of a recess. */
const MAIN = 0.8
/** A dimension this near to the line of the face of a wall would read as that wall, also when another wall stands between its end and that face. On paper. */
const IN_LINE = 1
const THICKEST = 6
/** Two dimensions whose ends are this near, in two rooms without a wall between them, say the same thing. On paper. */
const SAME_ENDS = 2.5
/** Two rooms whose outlines are this near are open to each other. On paper. */
const TOUCHING = 0.05
/** Up to so many rooms, the sizes that have no place in them are written beside the plan. More of them are only counted. */
const FEW = 10
/** A wall of an old house may lean by 4 degrees and still be measured as if it were square to the dimension. */
const SQUARE = Math.tan((4 * Math.PI) / 180)
/** What a crossed line costs, compared with a millimetre of length. */
const CROSSED = 2
/** The sign of a floor level is made smaller where there is little room. */
const LEVEL_SIZES = [1, 0.75]
const AROUND_LEVEL = 1

export interface PlanRoom {
  room: Room
  /** On paper. Null when the room is open. */
  boundary: Polygon | null
  area: number | null
  /** On paper: where the architect named the room. */
  at: Spot
}

/** What is written in a room. Nothing when the style leaves out both its name and its area. A void has no area. */
export function rowsOfRoom({ room, area }: PlanRoom, { font, size, hides }: Look): Row[] {
  return [
    ...(room.name && !hides.has('room-names') ? [{ text: room.name, size: size.room, strong: true, ink: 'text', font } satisfies Row] : []),
    ...(hides.has('areas') || room.use === 'void' ? [] : [{ text: area === null ? 'surface à compléter' : squareMetres(area), size: size.area, strong: false, ink: area === null ? 'incomplete' : 'text', font } satisfies Row]),
  ]
}

/** The name and area of a room, where they cover the least. Null when it has no place for them. `walls` knows their outlines, doors included. */
export function roomLabel({ boundary, at }: PlanRoom, rows: readonly [Row, ...Row[]], ground: Ground, walls: Ground): Mark[] | null {
  const settings = settingsOf(rows)
  const label = boundary
    ? settle(settings, at, boxOf(boundary.outer), STEP, (box) => (fits(box, boundary) ? ground.under(box) : null))
    : settle(settings, at, grown({ minX: at[0], minY: at[1], maxX: at[0], maxY: at[1] }, OPEN), STEP, (box) => (isOnThisSide(at, box, walls) ? ground.under(box) : null))
  return label && label.cost < TOO_COVERED ? label.marks : null
}

/** Whether no wall stands between a place and a label, for a room whose limits are not known. */
const isOnThisSide = (at: Spot, box: Box, walls: Ground) => {
  const { minX, minY, maxX, maxY } = box
  return walls.under(box) === 0 && ([[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]] as const).every((corner) => walls.along(at, corner) === 0)
}

/** Where the lines of a plan are, and apart from them its furniture and its texts. */
export interface PlanGround {
  all: Ground
  furniture: Ground
  texts: Ground
  /** The places that the furniture fills. */
  items: readonly Polygon[]
  /** What draws the walls. */
  walls: readonly Mark[]
}

type Segment = readonly [Spot, Spot]

/** A dimension that is drawn, with the room that it measures. */
interface Shown {
  ends: Segment
  room: Polygon
}

/** One direction of a room: its dimension, and its length in metres. Without marks and not shown, it has no place in the room. */
interface Size {
  marks: Mark[]
  length: number
  /** By this dimension, or by the one of a room that is open to this one. */
  isShown: boolean
  /** Of the dimension, when it is drawn. */
  ends?: Segment
}

/** A ground with what is tried on it, which is forgotten afterwards. */
function tried(ground: Ground, box: Box): Ground {
  const more = groundOf(box)
  return { add: more.add, under: (at) => ground.under(at) + more.under(at), along: (from, to) => ground.along(from, to) + more.along(from, to) }
}

/** A dimension on a ground: the other size of its room crosses its line, but not its figure. */
function put({ all, texts }: PlanGround, marks: readonly Mark[]) {
  all.add(marks, WEIGHT.furniture)
  for (const one of [all, texts]) one.add(marks.filter(({ kind }) => kind === 'text'), WEIGHT.text)
}

/**
 * The two main sizes of each room, each on the line where it crosses the least, and behind the furniture where no line is free.
 * Those that have no place in their room are written beside the plan, unless more sizes are left out than drawn: the scale is then too small for them, and nobody looks for them.
 */
export function roomSizes(rooms: readonly PlanRoom[], ground: PlanGround, around: Around, mm: number, look: Look): Mark[] {
  const { font, size: { area: height }, dimensions: { unit } } = look
  const faces = ground.walls.flatMap((mark) => (mark.kind === 'line' && mark.ink !== 'insulation' && mark.ink !== 'above'
    ? mark.points.slice(mark.closed ? 0 : 1).map((to, i): Segment => [mark.points.at(mark.closed ? i - 1 : i)!, to]) : []))
  const shown: Shown[] = []
  const beside: [name: string, sizes: string][] = []
  const all: Size[] = []
  const marks = rooms.flatMap(({ room, boundary }) => {
    for (const main of boundary ? sidesOf(boundary.outer) : []) {
      const directions = [main, [-main[1], main[0]] as const].map(forwards)
      const box = boxOf(boundary!.outer)
      const inOrder = (order: readonly Spot[]) => {
        const own = { ...ground, all: tried(ground.all, box), texts: tried(ground.texts, box) }
        return order.flatMap((direction) => {
          const size = sizeAcross(boundary!, direction, own, faces, shown, mm, look)
          put(own, size?.marks ?? [])
          return size ?? []
        })
      }
      const count = (sizes: readonly Size[]) => sizes.filter(({ isShown }) => isShown).length
      // The figure of the first size may stand in the only place of the second one: the other order is then tried.
      const first = inOrder(directions)
      const second = count(first) < first.length ? inOrder([...directions].reverse()).reverse() : first
      const sizes = count(second) > count(first) ? second : first
      if (sizes.length === 0) continue
      for (const { marks, ends } of sizes) {
        put(ground, marks)
        if (ends) shown.push({ ends, room: boundary! })
      }
      all.push(...sizes)
      if (room.name && room.use !== 'void' && sizes.some(({ isShown }) => !isShown)) beside.push([room.name, sizes.map(({ length }) => figureOf(printed([length])[0]!, unit)).join(' × ')])
      return sizes.flatMap((size) => size.marks)
    }
    return []
  })
  if (beside.length === 0 || all.filter(({ isShown }) => !isShown).length * 2 > all.length) return marks
  const rows = beside.length > FEW ? [[`${beside.length} pièces n'ont pas de place pour leurs cotes intérieures.`, '']] : [['Cotes intérieures sans place sur le plan', ''], ...beside.sort(([a], [b]) => a.localeCompare(b, 'fr'))]
  const second = height + Math.max(...beside.map(([name]) => textWidth(name, height, { font })))
  const list = rows.flatMap(([name, sizes], i) => [
    words('text', [0, -i * height * LINE], name!, height, { align: 'left', font, strong: i === 0 && rows.length > 1 }),
    ...(sizes ? [words('text', [second, -i * height * LINE], sizes, height, { align: 'left', font })] : []),
  ])
  return [...marks, ...listBeside(1, () => list, ground.all, around)]
}

/** The directions of the sides of a room, the longest first. */
function sidesOf(ring: readonly Point[]): Spot[] {
  const sides = ring.map(([x, y], i): { at: Spot; length: number } => {
    const [nx, ny] = ring[(i + 1) % ring.length]!
    const length = Math.hypot(nx - x, ny - y)
    return { at: [(nx - x) / length, (ny - y) / length], length }
  }).sort((a, b) => b.length - a.length)
  const isSame = ([ax, ay]: Spot, [bx, by]: Spot) => Math.min(Math.abs(ax * by - ay * bx), Math.abs(ax * bx + ay * by)) < SQUARE
  return sides.filter(({ at, length }, i) => length > 0 && !sides.slice(0, i).some((longer) => isSame(longer.at, at))).map(({ at }) => at).slice(0, DIRECTIONS)
}

/** From left to right, or upwards, as the figures are read. */
const forwards = ([x, y]: Spot): Spot => (x < -1e-6 || (Math.abs(x) <= 1e-6 && y < 0) ? [-x, -y] : [x, y])

/** The dimension between two walls square to a direction, with its figure at one of some places along it. Null when nothing is measured that way. */
function sizeAcross(boundary: Polygon, [dx, dy]: Spot, { all: ground, furniture, texts, items }: PlanGround, faces: readonly Segment[], shown: readonly Shown[], mm: number, look: Look): Size | null {
  const turn = ([x, y]: Point): Point => [x * dx + y * dy, y * dx - x * dy]
  const back = (u: number, v: number): Spot => [u * dx - v * dy, u * dy + v * dx]
  const flat: Polygon = { outer: boundary.outer.map(turn), holes: boundary.holes.map((hole) => hole.map(turn)) }
  const box = boxOf(flat.outer)
  const walls = ringsOf(flat).flatMap((ring) => {
    const tops = topsOfArcs(ring)
    return ring.flatMap(([x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length]!
      const lean = (nx - x) / (ny - y)
      return Math.abs(lean) < SQUARE ? [{ x, y, lean, low: Math.min(y, ny), high: Math.max(y, ny), top: tops[i]! }] : []
    })
  })
  /** Where a wall that the line meets is measured. A round one where it goes furthest, a hair away, and not where the line happens to fall. */
  const endAt = (x: number, y: number) => {
    const wall = walls.find((one) => Math.abs(one.x + (y - one.y) * one.lean - x) < 0.01 && y > one.low && y < one.high)
    return wall && (wall.top ?? x)
  }
  // A room too narrow for a line is still measured, through its middle.
  const [first, last] = [box.minY + NEAREST, box.maxY - FROM_WALL + 1e-6]
  const apart = last - first > DEEP ? 2 * APART : APART
  const spans = (first > last ? [(box.minY + box.maxY) / 2] : Array.from({ length: Math.floor((last - first) / apart) + 1 }, (_, i) => first + i * apart)).flatMap((y) =>
    partsOf([[box.minX - 1, y], [box.maxX + 1, y]], [flat], 'inside').flatMap((part) => {
      const [from, to] = [endAt(part[0]![0], y), endAt(part.at(-1)![0], y)]
      return from !== undefined && to !== undefined && to - from > SMALLEST * mm ? [{ y, from, to }] : []
    }))
  if (spans.length === 0) return null
  const longest = Math.max(...spans.map(({ from, to }) => to - from))
  const size = { marks: [], length: longest / mm }
  const lines = faces.map(([a, b]) => [turn(a), turn(b)] as const).filter(([[ax, ay], [bx, by]]) =>
    Math.max(ax, bx) > box.minX - THICKEST && Math.min(ax, bx) < box.maxX + THICKEST && Math.max(ay, by) > box.minY - IN_LINE && Math.min(ay, by) < box.maxY + IN_LINE)
  /** Where a line crosses the one that lies at a height, or the one that stands at a place. */
  const crossing = ([a, b]: readonly [Point, Point], at: number, axis: 0 | 1) => {
    const [from, to, other] = [a[axis] - at, b[axis] - at, 1 - axis]
    return from > 0 !== to > 0 ? a[other]! + ((b[other]! - a[other]!) * from) / (from - to) : undefined
  }
  const isBetween = (at: number | undefined, a: number, b: number) => at !== undefined && at > Math.min(a, b) && at < Math.max(a, b)
  // A room that is open to this one already shows this size: they touch, and no wall without thickness stands between both lines.
  const beside = shown.filter(({ room }) => [[room, boundary], [boundary, room]].some(([a, b]) => a!.outer.some(([x, y]) => gapToRing(b!.outer, x, y) < TOUCHING)))
    .map(({ ends: [a, b] }) => [turn(a), turn(b)] as const)
  const isSaid = ({ y, from, to }: typeof spans[number]) => beside.some(([[ax, ay], [bx, by]]) =>
    Math.abs(ay - by) < IN_LINE && Math.abs(Math.min(ax, bx) - from) < SAME_ENDS && Math.abs(Math.max(ax, bx) - to) < SAME_ENDS
    && !lines.some((line) => isBetween(crossing(line, (from + to) / 2, 0), y, ay)))
  // A line going on where the face of a wall ends would be read as that wall, and so would one that runs too near along a face.
  const isInLine = ({ y, from, to }: typeof spans[number]) => lines.some(([[ax, ay], [bx, by]]) => {
    const [left, right] = [Math.min(ax, bx), Math.max(ax, bx)]
    const near = right > from + IN_LINE && left < to - IN_LINE ? NEAREST : IN_LINE
    return Math.abs(ay - y) < near && Math.abs(by - y) < near && right - left > IN_LINE && right > from - THICKEST && left < to + THICKEST
  })
  const main = spans.filter(({ from, to }) => to - from >= longest * MAIN)
  if (main.some(isSaid)) return { ...size, isShown: true }
  const letters = look.size.dimension
  const [width, height] = [textWidth(figureOf(printed([longest / mm])[0]!, look.dimensions.unit), letters, look) / 2, letters * 0.45]
  const [halfX, halfY] = [Math.abs(dx) * width + Math.abs(dy) * height, Math.abs(dy) * width + Math.abs(dx) * height]
  const isFree = ([u, v]: Spot) => ground.under({ minX: u - halfX, maxX: u + halfX, minY: v - halfY, maxY: v + halfY }) === 0 && !items.some((item) => contains(item, [u, v]))
  const least = width + BESIDE * Math.max(1, look.texts)
  const along = (one: Ground, { y, from, to }: typeof spans[number], inside = 0) => [-1, 0, 1].reduce((total, aside) => total + one.along(back(from + inside, y + aside), back(to - inside, y + aside)), 0)
  // What each line meets is the same for every way of drawing it.
  const free = main.filter((span) => span.y < last && span.to - span.from >= 2 * least && !isInLine(span)).flatMap((span) => {
    const { y, from, to } = span
    const ends: Segment = [back(from, y), back(to, y)]
    if (ends.some(([u, v]) => texts.under(grown({ minX: u, minY: v, maxX: u, maxY: v }, END * look.texts)) > 0)) return []
    const met = along(furniture, span)
    const isSeen = met === 0 || ![[from, from + SEEN], [to - SEEN, to]].some(([a, b]) => partsOf([back(a!, y), back(b!, y)] as Point[], items, 'inside').length > 0)
    // What the line crosses, and what it would run along.
    const crossed = along(ground, span, 1.5)
    // The longest is the most useful, then the one nearest to a wall.
    return [{ ...span, ends, met, isSeen, crossed, weight: crossed * CROSSED - (to - from) + Math.min(y - box.minY, box.maxY - y) * 0.05 }]
  })
  for (const { places, isBehind, under, isAcross } of WAYS) {
    let best: { marks: Mark[]; weight: number; ends: Segment } | undefined
    for (const span of free) {
      const { y, from, to, ends, met, crossed, weight } = span
      if (y < box.minY + under - 1e-6 || (met > 0 && !(isBehind && span.isSeen)) || (best && weight >= best.weight)) continue
      if (isAcross ? along(texts, span) > 0 || lines.some((line) => [-1, 0, 1].some((aside) => isBetween(crossing(line, y + aside, 1), from + IN_LINE, to - IN_LINE))) : crossed - met > TOO_HEAVY) continue
      const middleAt = (aside: number) => back((from + to) / 2 + aside * (to - from), y + 0.7 + letters * 0.36)
      const aside = places.find((place) => (0.5 - Math.abs(place)) * (to - from) >= least && isFree(middleAt(place)))
      if (aside === undefined) continue
      const moves = aside * (to - from)
      const marks = chain([0, (to - from) / mm], mm, { at: ends[0], direction: [dx, dy], reach: 0 }, look).map((mark) => (mark.kind === 'text' ? moved([mark], [dx * moves, dy * moves])[0]! : mark))
      best = { marks: isBehind ? uncovered(marks, items) : marks, weight, ends }
    }
    if (best) return { ...size, marks: best.marks, isShown: true, ends: best.ends }
  }
  return { ...size, isShown: false }
}

/** The sign of a floor level in plan: a circle with two filled quarters, and the height above level 0,00. Left out when it would cover a text. */
export function floorLevel(elevation: number, shape: Polygon, wanted: Spot, ground: Ground, { font, size: sizes, texts }: Look): Mark[] {
  const text = signed(elevation)
  for (const by of LEVEL_SIZES) {
    const [radius, size] = [1.5 * by * texts, sizes.level * by]
    const width = radius * 2 + 1 + textWidth(text, size, { font })
    const boxAt = ([x, y]: Spot): Box => ({ minX: x - radius, maxX: x - radius + width, minY: y - radius, maxY: y + radius })
    const found = bestPlace(placesIn(boxOf(shape.outer), STEP), wanted, (spot) => {
      const box = boxAt(spot)
      return fits(box, shape) ? ground.under(grown(box, AROUND_LEVEL)) : null
    }, 0.12)
    if (!found || found.weight >= WEIGHT.text) continue
    const [x, y] = found.place
    const quarter = (from: number): Spot[] => [[x, y], ...Array.from({ length: 7 }, (_, i): Spot => {
      const angle = ((from + i * 15) * Math.PI) / 180
      return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)]
    })]
    return [
      { kind: 'area', ink: 'level', rings: [quarter(0)] },
      { kind: 'area', ink: 'level', rings: [quarter(180)] },
      { kind: 'arc', ink: 'level', centre: [x, y], radius, from: 0, to: 360 },
      line('level', [[x - radius, y], [x + radius, y]]),
      line('level', [[x, y - radius], [x, y + radius]]),
      words('level', [x + radius + 1, y - size * 0.36], text, size, { align: 'left', font }),
    ]
  }
  return []
}

/** "+3,20", "−0,02" or "±0,00". */
export function signed(elevation: number): string {
  const text = decimal(elevation)
  return /[1-9]/.test(text) ? `${elevation > 0 ? '+' : ''}${text}` : `±${text.replace('−', '')}`
}
