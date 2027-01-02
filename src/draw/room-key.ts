import { boxOf as boxAround } from '../plan/polygon'
import type { Row } from './label'
import type { Look } from './look'
import { boxOf, grown, moved, words, type Box } from './paper'
import { bestPlace, fits, placesIn, WEIGHT, type Ground } from './place'
import type { PlanRoom } from './plan-rooms'
import { textWidth } from './text'
import type { Mark, Spot } from './types'

/** From one line of a list to the next, as a part of the size. */
export const LINE = 1.5
/** Radius of the circle around a number, as a part of its size, for one figure and for two. */
const CIRCLE = [0.72, 0.88] as const
/** Smaller numbers, where a room has little room. Large letters end with the smallest number of the usual ones. */
const SMALLER = [1, 0.8, 0.62]
const sizesFor = (texts: number) => [...SMALLER, ...(texts > 1 ? [SMALLER.at(-1)! / texts] : [])]
const PULL = 0.25
/** A number may go further in its room, to leave the furniture clear. */
const PULL_IN_ROOM = 0.05
/** How far it may go where the limits of the room are not known. */
const NEAR = 8
/** Distance between two places that are tried for the list, in millimetres of paper. */
const STEP = 2
/** What a millimetre that the sheet has no place for costs, compared with one that it has. */
const BEYOND = 20
/** What an upright sheet costs, in millimetres: a list alone is a weak reason to turn the sheet. */
const TURNED = 40
/** A list may have this many columns. One more costs as much as this many millimetres. */
const COLUMNS = 4
const COLUMN = 4
/** White space around the list, so that it is not taken for a part of the dimensions. */
const AROUND = 4

/** A room that has no place for its name: a number stands in it, and a list beside the plan says the rest. */
export interface KeyedRoom {
  room: PlanRoom
  /** Its name and its area, or only one of them. */
  rows: readonly [Row, ...Row[]]
}

/** What surrounds a list, in millimetres of paper. */
export interface Around {
  building: Box
  /** The building and its dimensions. */
  drawn: Box
  /** Where the list can go. */
  near: Box
  /** The widths and heights that the sheet leaves for all this: lying first, then upright. None before a format is chosen. */
  largest: readonly Spot[]
}

export function roomKey(rooms: readonly KeyedRoom[], ground: Ground, around: Around, look: Look): Mark[] {
  if (rooms.length === 0) return []
  // Numbers go up as one reads: from the top to the bottom, then from left to right.
  const sorted = [...rooms].sort((a, b) => b.room.at[1] - a.room.at[1] || a.room.at[0] - b.room.at[0])
  const numbers = numberMarks(sorted.map(({ room }) => room), ground, look)
  ground.add(numbers, WEIGHT.text)
  return [...numbers, ...listBeside(sorted.length, (count) => columnsOf(sorted, count, look), ground, around)]
}

/** A number in each room, all of one size: the largest that fits everywhere. */
function numberMarks(rooms: readonly PlanRoom[], ground: Ground, { font, size, texts }: Look): Mark[] {
  const radiusOf = (i: number, height: number) => height * CIRCLE[i < 9 ? 0 : 1]
  const placeIn = ({ boundary, at }: PlanRoom, radius: number): Spot | null => {
    const boxAt = ([x, y]: Spot): Box => ({ minX: x - radius, maxX: x + radius, minY: y - radius, maxY: y + radius })
    const isIn = (spot: Spot) => (boundary ? fits(boxAt(spot), boundary) : ground.along(at, spot) < WEIGHT.wall)
    const around = boundary ? boxAround(boundary.outer) : { minX: at[0] - NEAR, maxX: at[0] + NEAR, minY: at[1] - NEAR, maxY: at[1] + NEAR }
    const found = bestPlace(placesIn(around, 0.5), at, (spot) => (isIn(spot) ? ground.under(boxAt(spot)) : null), PULL_IN_ROOM)
    return found && found.weight < WEIGHT.text ? found.place : null
  }
  const tries = sizesFor(texts).map((by) => {
    const height = size.area * by
    return { height, places: rooms.map((room, i) => placeIn(room, radiusOf(i, height))) }
  })
  const { height, places } = tries.find((one) => one.places.every((place) => place !== null)) ?? tries.at(-1)!
  return rooms.flatMap(({ at }, i): Mark[] => {
    const [x, y] = places[i] ?? at
    return [
      words('text', [x, y - height * 0.36], String(i + 1), height, { strong: true, font }),
      { kind: 'arc', ink: 'dimension', centre: [x, y], radius: radiusOf(i, height), from: 0, to: 360 },
    ]
  })
}

/** A list of so many lines, where the drawing leaves room for it outside the building and grows the least, in one column or in several. */
export function listBeside(lines: number, columns: (count: number) => Mark[], ground: Ground, { building, drawn, near, largest }: Around): Mark[] {
  const corner: Spot = [building.minX, drawn.minY]
  const ways = Array.from({ length: Math.min(COLUMNS, lines) }, (_, i) => {
    const marks = columns(i + 1)
    const own = boxOf(marks)
    const [wide, high] = [own.maxX - own.minX, own.maxY - own.minY]
    let least = Infinity
    const found = bestPlace(placesIn({ ...near, maxX: near.maxX - wide, maxY: near.maxY - high }, STEP), corner, ([x, y]) => {
      const box = { minX: x, minY: y, maxX: x + wide, maxY: y + high }
      const [across, up] = [Math.max(box.maxX, drawn.maxX) - Math.min(x, drawn.minX), Math.max(box.maxY, drawn.maxY) - Math.min(y, drawn.minY)]
      const growth = across - (drawn.maxX - drawn.minX) + up - (drawn.maxY - drawn.minY)
      const beyond = largest.length > 0 ? Math.min(...largest.map((sheet, turn) => (Math.max(0, across - sheet[0]) + Math.max(0, up - sheet[1])) * BEYOND + turn * TURNED)) : 0
      const weight = i * COLUMN + growth + beyond + Math.hypot(x - corner[0], y - corner[1]) * PULL
      if (weight >= least || meet(grown(box, AROUND), building) || ground.under(grown(box, AROUND)) > 0) return null
      least = weight
      return weight
    }, 0)
    return { marks: moved(marks, [-own.minX, -own.minY]), place: found?.place ?? [drawn.minX, drawn.minY - high - AROUND] as Spot, weight: found?.weight ?? Infinity }
  })
  const best = ways.reduce((a, b) => (b.weight < a.weight ? b : a))
  return moved(best.marks, best.place)
}

/** The numbers, names and areas of the rooms, read from the top to the bottom of each column. */
function columnsOf(rooms: readonly KeyedRoom[], count: number, { font, size }: Look): Mark[] {
  const [height, line] = [size.area, size.area * LINE]
  const perColumn = Math.ceil(rooms.length / count)
  let left = 0
  return Array.from({ length: count }, (_, column) => rooms.slice(column * perColumn, (column + 1) * perColumn)).filter((own) => own.length > 0).flatMap((own, column) => {
    const names = left + height * 2
    const areas = names + Math.max(...own.map(({ rows: [first] }) => textWidth(first.text, height, { font }))) + height
    const marks = own.flatMap(({ rows }, i) => [
      words('text', [left, -i * line], String(column * perColumn + i + 1), height, { align: 'left', strong: true, font }),
      ...rows.map(({ ink, text }, at) => words(ink, [at === 0 ? names : areas, -i * line], text, height, { align: 'left', font })),
    ])
    left = boxOf(marks).maxX + height * 2
    return marks
  })
}

const meet = (a: Box, b: Box) => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY
