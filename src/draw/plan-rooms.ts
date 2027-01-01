import { decimal, squareMetres } from '../core/french'
import type { Point, Room } from '../core/types'
import type { Polygon } from '../plan'
import { boxOf, contains } from '../plan/polygon'
import { topsOfArcs } from './bows'
import { chain } from './chain'
import { uncovered } from './clip'
import { settingsOf, settle, type Row } from './label'
import type { Look } from './look'
import { grown, line, moved, words, type Box } from './paper'
import { bestPlace, fits, placesIn, WEIGHT, type Ground } from './place'
import { partsOf, ringsOf } from './region'
import { textWidth } from './text'
import type { Mark, Spot } from './types'

/** On paper, in millimetres. */
const STEP = 1
/** How far the name of a room without known limits may go from where the architect named it. */
const OPEN = 25
/** From this cost on, a name is easier to read beside the building. */
const TOO_COVERED = 60
/** From a wall to the dimension that runs along it, and the shortest one that is drawn. Its figure stands on one side of it: on the other one it may go nearer in a small room. */
const FROM_WALL = 5
const NEAREST = 2.5
const SHORTEST = 14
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
/** How a dimension is drawn, from the clearest to the last one. */
const WAYS = [
  { places: [0], isBehind: false, under: FROM_WALL },
  { places: ASIDE, isBehind: false, under: FROM_WALL },
  { places: ANYWHERE, isBehind: false, under: NEAREST },
  { places: ANYWHERE, isBehind: true, under: NEAREST },
]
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
}

/** The two main sizes of a room, each on the line where it crosses the least, and behind the furniture where no line is free. Left out when there is no room for them. */
export function roomSizes({ boundary }: PlanRoom, ground: PlanGround, mm: number, look: Look): Mark[] {
  if (!boundary) return []
  for (const main of sidesOf(boundary.outer)) {
    const sizes = [main, [-main[1], main[0]] as const].map(forwards).flatMap((direction) => {
      let marks: Mark[] = []
      for (const way of WAYS) if (marks.length === 0) marks = widestAcross(boundary, direction, way, ground, mm, look)
      // The other size of the room crosses this one, but not its figure.
      ground.all.add(marks, WEIGHT.furniture)
      const figures = marks.filter(({ kind }) => kind === 'text')
      for (const one of [ground.all, ground.texts]) one.add(figures, WEIGHT.text)
      return marks
    })
    if (sizes.length > 0) return sizes
  }
  return []
}

/** The directions of the sides of a room, the longest first. */
function sidesOf(ring: readonly Point[]): Spot[] {
  const sides = ring.map(([x, y], i): { at: Spot; length: number } => {
    const [nx, ny] = ring[(i + 1) % ring.length]!
    const length = Math.hypot(nx - x, ny - y)
    return { at: [(nx - x) / length, (ny - y) / length], length }
  }).sort((a, b) => b.length - a.length)
  const isSame = ([ax, ay]: Spot, [bx, by]: Spot) => Math.min(Math.abs(ax * by - ay * bx), Math.abs(ax * bx + ay * by)) < SQUARE
  return sides.filter(({ at, length }, i) => length > SHORTEST && !sides.slice(0, i).some((longer) => isSame(longer.at, at))).map(({ at }) => at)
}

/** From left to right, or upwards, as the figures are read. */
const forwards = ([x, y]: Spot): Spot => (x < -1e-6 || (Math.abs(x) <= 1e-6 && y < 0) ? [-x, -y] : [x, y])

/** The dimension between two walls square to a direction, with its figure at one of some places along it. */
function widestAcross(boundary: Polygon, [dx, dy]: Spot, { places, isBehind, under }: typeof WAYS[number], { all: ground, furniture, texts, items }: PlanGround, mm: number, look: Look): Mark[] {
  const turn = ([x, y]: Point): Point => [x * dx + y * dy, y * dx - x * dy]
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
  let best: { marks: Mark[]; weight: number } | undefined
  for (let y = box.minY + under; y <= box.maxY - FROM_WALL + 1e-6; y += 1) {
    for (const part of partsOf([[box.minX - 1, y], [box.maxX + 1, y]], [flat], 'inside')) {
      const [from, to] = [endAt(part[0]![0], y), endAt(part.at(-1)![0], y)]
      if (from === undefined || to === undefined || to - from < SHORTEST * Math.max(1, look.texts)) continue
      const back = (u: number, v: number): Spot => [u * dx - v * dy, u * dy + v * dx]
      const at = back(from, y)
      const met = [-1, 0, 1].reduce((total, aside) => total + furniture.along(back(from, y + aside), back(to, y + aside)), 0)
      if (met > 0 && !isBehind) continue
      if (isBehind && [[from, from + SEEN], [to - SEEN, to]].some(([a, b]) => partsOf([back(a!, y), back(b!, y)] as Point[], items, 'inside').length > 0)) continue
      if ([at, back(to, y)].some(([u, v]) => texts.under(grown({ minX: u, minY: v, maxX: u, maxY: v }, END * look.texts)) > 0)) continue
      // What the line crosses, and what it would run along.
      const crossed = [-1, 0, 1].reduce((total, aside) => total + ground.along(back(from + 1.5, y + aside), back(to - 1.5, y + aside)), 0)
      // The longest is the most useful, then the one nearest to a wall.
      const weight = crossed * CROSSED - (to - from) + Math.min(y - box.minY, box.maxY - y) * 0.05
      if (crossed - met > TOO_HEAVY || (best && weight >= best.weight)) continue
      const marks = chain([0, (to - from) / mm], mm, { at, direction: [dx, dy], reach: 0 }, look)
      const figure = marks.find((mark) => mark.kind === 'text')!
      const middleAt = (aside: number) => back((from + to) / 2 + aside * (to - from), y + 0.7 + figure.size * 0.36)
      const [width, height] = [textWidth(figure.text, figure.size, figure) / 2, figure.size * 0.45]
      const [halfX, halfY] = [Math.abs(dx) * width + Math.abs(dy) * height, Math.abs(dy) * width + Math.abs(dx) * height]
      const isFree = ([u, v]: Spot) => ground.under({ minX: u - halfX, maxX: u + halfX, minY: v - halfY, maxY: v + halfY }) === 0 && !items.some((item) => contains(item, [u, v]))
      const aside = places.find((place) => isFree(middleAt(place)))
      if (aside === undefined) continue
      const along = aside * (to - from)
      const placed = marks.map((mark) => (mark === figure ? moved([figure], [dx * along, dy * along])[0]! : mark))
      best = { marks: isBehind ? uncovered(placed, items) : placed, weight }
    }
  }
  return best?.marks ?? []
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
