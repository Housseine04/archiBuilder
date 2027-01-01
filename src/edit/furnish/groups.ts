import type { Id, Item } from '../../core/types'
import { modelOf, sizeOf } from '../../library'
import { GAP, PASSAGE } from './measures'

/** One item of a group. `turn` is its own rotation, in degrees. */
interface Part extends Area, Pick<Item, 'model' | 'variant'> {
  turn: number
  /** What it hides of a window behind it. */
  height: number
}

/** A rectangle by its middle. */
export interface Area {
  x: number
  y: number
  width: number
  depth: number
}

/**
 * Items that belong together. Against a wall, x runs along it to the right, and the wall is at y = 0 with the room below.
 * In the open, 0 is the middle.
 */
export interface Group {
  parts: readonly Part[]
  /** Floor that stays free and that one can reach. */
  uses: readonly Area[]
  /** What takes room on the floor, when that is less than the whole of the parts. */
  solids?: readonly Area[]
}

/** Heights that count in front of a window: a tap, a cushion or a pane of glass does not hide it. */
const LOW: Readonly<Record<Id, number>> = {
  'kitchen-run/low': 0.9, 'kitchen-run/short': 0.9, 'bed-double': 0.6, 'bed-single': 0.6, sofa: 0.7, sink: 0.85, bathtub: 0.6, shower: 0.9, plant: 0, lamp: 0,
}

export function part(model: Id, variant: string | undefined, x: number, y: number, turn = 0): Part {
  const found = modelOf(model)
  if (!found) throw new Error(`The library has no ${model}`)
  const [width, depth, height] = sizeOf(found, variant)
  return { model, ...(variant && { variant }), x, y, turn, width, depth, height: LOW[`${model}/${variant}`] ?? LOW[model] ?? height }
}

/** With its back to the wall. `x` is its middle. */
function backed(model: Id, variant?: string, x = 0): Part {
  const one = part(model, variant, x, 0)
  return { ...one, y: -one.depth / 2 }
}

/** The floor in front of an item that stands against the wall. */
const inFront = ({ x, width, depth }: Part, free: number = PASSAGE.step): Area => ({ x, y: -depth - free / 2, width, depth: free })

/** One item, with what it needs in front. */
export function single(model: Id, variant?: string, free?: number): Group {
  const one = backed(model, variant)
  return { parts: [one], uses: free === 0 ? [] : [inFront(one, free)] }
}

const CHAIR = { depth: 0.51, space: 0.62 }

/** Chairs on one side of a table whose edge is at y, seen from below: they look up at it. */
function row(count: number, width: number, y: number, model: Id = 'chair', variant?: string): Part[] {
  const each = Math.min(width / count, 0.75)
  return Array.from({ length: count }, (_, i) => part(model, variant, (i - (count - 1) / 2) * each, y - GAP.chair - CHAIR.depth / 2, 180))
}

const turned = ({ x, y, turn, ...rest }: Part, quarters: number): Part => {
  const [cos, sin] = ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[quarters % 4]!
  return { ...rest, x: x * cos - y * sin, y: x * sin + y * cos, turn: (turn + quarters * 90) % 360 }
}

interface Seats {
  /** On each long side, and at each end. */
  sides: number
  ends: 0 | 1
  chair?: string
}

/** A table in the open, with chairs on its four sides and the floor to pull them back. */
export function table(model: Id, variant: string, { sides, ends, chair }: Seats): Group {
  const top = part(model, variant, 0, 0)
  const { width, depth } = top
  const long = row(sides, width, -depth / 2, 'chair', chair)
  const short = ends ? row(1, depth, -width / 2, 'chair', chair) : []
  /** Where one pulls a chair back, or walks past. */
  const behind = (edge: number, seats: number) => edge + (seats > 0 ? GAP.chair + CHAIR.depth : 0) + PASSAGE.step / 2
  return {
    parts: [top, ...long, ...long.map((one) => turned(one, 2)), ...short.map((one) => turned(one, 1)), ...short.map((one) => turned(one, 3))],
    uses: [-1, 1].flatMap((side) => [
      { x: 0, y: side * behind(depth / 2, sides), width, depth: PASSAGE.step },
      { x: side * behind(width / 2, ends), y: 0, width: PASSAGE.step, depth },
    ]),
  }
}

export function roundTable(model: Id, variant: string, seats: number, chair?: string): Group {
  const top = part(model, variant, 0, 0)
  const away = top.width / 2 + GAP.chair + CHAIR.depth / 2
  const parts = Array.from({ length: seats }, (_, i): Part => {
    const angle = (i * 360) / seats
    const a = (angle * Math.PI) / 180
    return part('chair', chair, away * Math.cos(a), away * Math.sin(a), (angle + 270) % 360)
  })
  const out = top.width / 2 + GAP.chair + CHAIR.depth + PASSAGE.step / 2
  const around = [-1, 1].flatMap((side) => [{ x: side * out, y: 0 }, { x: 0, y: side * out }])
  return { parts: [top, ...parts], uses: around.map((at) => ({ ...at, width: PASSAGE.step, depth: PASSAGE.step })) }
}

/** A table whose end touches the wall, with chairs along its two long sides. */
export function tableFromWall(model: Id, variant: string, sides: number): Group {
  const { parts, uses } = table(model, variant, { sides, ends: 0 })
  const reach = parts[0]!.width / 2
  return {
    parts: parts.map((one) => turned(one, 1)).map((one) => ({ ...one, y: one.y - reach })),
    uses: uses.filter(({ x }) => x === 0).map(({ y, width, depth }) => ({ x: y, y: -reach, width: depth, depth: width })),
  }
}

/** A table along the wall, with chairs in front of it. */
export function tableAlongWall(model: Id, variant: string, seats: number): Group {
  const top = backed(model, variant)
  const chairs = row(seats, top.width, -top.depth)
  return { parts: [top, ...chairs], uses: [{ x: 0, y: -top.depth - GAP.chair - CHAIR.depth - PASSAGE.step / 2, width: top.width, depth: PASSAGE.step }] }
}

/** A desk against the wall, where one looks at it. */
export function desk(variant?: string): Group {
  return tableAlongWall('desk', variant ?? 'usual', 1)
}

/** A desk in the room, where one sits with one's back to the wall. */
export function deskInRoom(variant: string, way: 1 | -1): Group {
  const chair = { ...part('chair', 'arms', 0, 0), y: -PASSAGE.least - CHAIR.depth / 2 }
  const top = part('desk', variant, 0, 0, 180)
  const y = chair.y - CHAIR.depth / 2 - GAP.chair - top.depth / 2
  const end = -y + top.depth / 2
  return { parts: [{ ...top, y }, chair], uses: [{ x: way * (top.width / 2 + PASSAGE.step / 2), y: -end / 2, width: PASSAGE.step, depth: end }] }
}

/** A bed with its head against the wall. One gets in from these sides. */
export function bed(model: Id, variant: string, sides: ReadonlyArray<1 | -1>): Group {
  const one = backed(model, variant)
  const own = variant === 'stands' ? part(model, 'usual', 0, 0).width : one.width
  // Beside the pillows there may be a bedside table, and one walks past it.
  const head = 0.5
  return {
    parts: [one],
    solids: [{ ...one, width: own }, { ...one, y: -head / 2, depth: head }],
    uses: sides.map((side) => ({ x: side * (own / 2 + PASSAGE.step / 2), y: -(head + one.depth) / 2, width: PASSAGE.step, depth: one.depth - head })),
  }
}

interface Lounge {
  sofa: 'three' | 'two'
  armchairs: ReadonlyArray<1 | -1>
  rug: boolean
}

/** A sofa against the wall, a low table in front of it, and armchairs at its sides. */
export function lounge({ sofa, armchairs, rug }: Lounge): Group {
  const seat = backed('sofa', sofa)
  const low = sofa === 'three' ? part('table-rect', 'low-rect', 0, 0) : part('table-rect', 'low-round', 0, 0)
  const carpet = part('rug', 'usual', 0, -seat.depth - 0.05 - 0.85)
  const y = rug ? carpet.y : -seat.depth - 0.42 - low.depth / 2
  const beside = (rug ? carpet.width / 2 : Math.max(seat.width, low.width + 2 * PASSAGE.step) / 2) + 0.06
  const chairs = armchairs.map((side) => {
    const one = part('armchair', undefined, 0, y, side === 1 ? 270 : 90)
    return { ...one, x: side * (beside + one.depth / 2) }
  })
  const open = ([-1, 1] as const).map((side) => ({ x: side * (low.width / 2 + PASSAGE.step / 2), y, width: PASSAGE.step - 0.05, depth: low.depth }))
  return { parts: [...(rug ? [carpet] : []), seat, { ...low, y }, ...chairs], uses: open }
}

/** Two sun loungers side by side, with their heads towards the wall. */
export function loungers(count: 1 | 2): Group {
  const one = backed('sun-lounger', 'raised')
  const apart = (one.width + PASSAGE.step) / 2
  const places = count === 1 ? [0] : [-apart, apart]
  return {
    parts: places.map((x) => ({ ...one, x })),
    uses: [{ x: count === 1 ? apart : 0, y: -one.depth / 2, width: PASSAGE.step, depth: one.depth }],
  }
}

/** Cabinets along the wall with the fridge at one end. */
export function kitchenRun(variant: string, fridge: 1 | -1 | 0): Group {
  const run = backed('kitchen-run', variant)
  if (fridge === 0) return { parts: [run], uses: [inFront(run, PASSAGE.kitchen)] }
  const cold = backed('fridge', 'usual')
  const beside = { ...cold, x: fridge * ((run.width + cold.width) / 2 + 0.01) }
  return { parts: [run, beside], uses: [inFront(run, PASSAGE.kitchen), inFront(beside)] }
}

/** A shower in the corner: its glass is on the side that is open. */
export function shower(wide: boolean, glass: 1 | -1): Group {
  const one = backed('shower', `${wide ? 'wide-' : ''}${glass === 1 ? 'right' : 'left'}`)
  return { parts: [one], uses: [inFront(one)] }
}

/** With the elbow room that it needs on each side. */
export function toilet(variant: 'standing' | 'hung'): Group {
  const one = backed('wc', variant)
  const depth = one.depth + PASSAGE.least
  return { parts: [one], uses: [{ x: 0, y: -depth / 2, width: 0.74, depth }] }
}

/** An armchair with a lamp at its side, and some air around them. */
export function readingCorner(side: 1 | -1): Group {
  const seat = backed('armchair')
  const lamp = { ...backed('lamp', 'straight'), x: side * 0.66 }
  return { parts: [seat, lamp], uses: [inFront(seat)], solids: [{ ...seat, width: seat.width + 0.4 }, { ...lamp, width: lamp.width + 0.2 }] }
}

/** A small table with a chair on each side, along the wall of a balcony. */
export function bistro(): Group {
  const top = backed('outdoor-table', 'round')
  const away = top.width / 2 + GAP.chair + CHAIR.depth / 2
  const chairs = ([-1, 1] as const).map((side) => ({ ...part('chair', 'arms', side * away, 0, side === 1 ? 270 : 90), y: top.y }))
  return { parts: [top, ...chairs], uses: [{ x: 0, y: -top.depth - PASSAGE.step / 2, width: top.width, depth: PASSAGE.step }] }
}
