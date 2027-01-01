import { boxOf as boxAround } from '../plan/polygon'
import type { Row } from './label'
import type { Look } from './look'
import { boxOf, grown, moved, words, type Box } from './paper'
import { bestPlace, fits, placesIn, WEIGHT, type Ground } from './place'
import type { PlanRoom } from './plan-rooms'
import { textWidth } from './text'
import type { Mark, Spot } from './types'

/** From one line of the list to the next, as a part of the size. */
const LINE = 1.5
/** Radius of the circle around a number, as a part of its size, for one figure and for two. */
const CIRCLE = [0.72, 0.88] as const
/** Smaller numbers, where a room has little room. */
const SMALLER = [1, 0.8, 0.62]
const PULL = 0.25
/** Distance between two places that are tried for the list, in millimetres of paper. */
const STEP = 2
/** White space around the list, so that it is not taken for a part of the dimensions. */
const AROUND = 4

/** A room that has no place for its name: a number stands in it, and a list beside the plan says the rest. */
export interface KeyedRoom {
  room: PlanRoom
  /** Its name and its area, or only one of them. */
  rows: readonly [Row, ...Row[]]
}

/** `drawn` holds the building and its dimensions, and `sheet` the place where the list can go. */
export function roomKey(rooms: readonly KeyedRoom[], ground: Ground, building: Box, drawn: Box, sheet: Box, look: Look): Mark[] {
  if (rooms.length === 0) return []
  // Numbers go up as one reads: from the top to the bottom, then from left to right.
  const sorted = [...rooms].sort((a, b) => b.room.at[1] - a.room.at[1] || a.room.at[0] - b.room.at[0])
  const numbers = numberMarks(sorted.map(({ room }) => room), ground, look)
  ground.add(numbers, WEIGHT.text)
  return [...numbers, ...listMarks(sorted, ground, [building.minX, drawn.minY], drawn, sheet, look)]
}

/** A number in each room, all of one size: the largest that fits everywhere. */
function numberMarks(rooms: readonly PlanRoom[], ground: Ground, { font, size }: Look): Mark[] {
  const radiusOf = (i: number, height: number) => height * CIRCLE[i < 9 ? 0 : 1]
  const placeIn = ({ boundary, at }: PlanRoom, radius: number): Spot | null => {
    const boxAt = ([x, y]: Spot): Box => ({ minX: x - radius, maxX: x + radius, minY: y - radius, maxY: y + radius })
    const found = boundary && bestPlace(placesIn(boxAround(boundary.outer), 0.5), at, (spot) => (fits(boxAt(spot), boundary) ? ground.under(boxAt(spot)) : null), PULL)
    return found && found.weight < WEIGHT.text ? found.place : null
  }
  const tries = SMALLER.map((by) => {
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

/** The names, where the drawing leaves room for them and grows the least, near a corner of the building. */
function listMarks(rooms: readonly KeyedRoom[], ground: Ground, corner: Spot, drawn: Box, sheet: Box, { font, size }: Look): Mark[] {
  const [height, line] = [size.area, size.area * LINE]
  const names = height * 2
  const areas = names + Math.max(...rooms.map(({ rows: [first] }) => textWidth(first.text, height, { font }))) + height
  const marks = rooms.flatMap(({ rows }, i) => [
    words('text', [0, -i * line], String(i + 1), height, { align: 'left', strong: true, font }),
    ...rows.map(({ ink, text }, column) => words(ink, [column === 0 ? names : areas, -i * line], text, height, { align: 'left', font })),
  ])
  const own = boxOf(marks)
  const [wide, high] = [own.maxX - own.minX, own.maxY - own.minY]
  let least = Infinity
  const places = placesIn({ ...sheet, maxX: sheet.maxX - wide, maxY: sheet.maxY - high }, STEP)
  const found = bestPlace(places, corner, ([x, y]) => {
    const box = { minX: x, minY: y, maxX: x + wide, maxY: y + high }
    const growth = Math.max(0, box.maxX - drawn.maxX) + Math.max(0, drawn.minX - x) + Math.max(0, box.maxY - drawn.maxY) + Math.max(0, drawn.minY - y)
    const weight = growth + Math.hypot(x - corner[0], y - corner[1]) * PULL
    if (weight >= least || ground.under(grown(box, AROUND)) > 0) return null
    least = weight
    return weight
  }, 0)
  const [x, y] = found?.place ?? [drawn.minX, drawn.minY - high - AROUND]
  return moved(marks, [x - own.minX, y - own.minY])
}
