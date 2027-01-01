import { dot, gap } from '../plane'
import {
  bed, bistro, deskInRoom, desk, kitchenRun, lounge, loungers, readingCorner, roundTable, shower, single, table, tableAlongWall, tableFromWall, toilet,
  type Group,
} from './groups'
import {
  airAround, depthAhead, isCentred, isInCorner, isSnug, isSquare, onlyWith, pick, placeOfModel, sharesDoor, toDoor, toWindow, windowsAround, type Judge,
} from './judge'
import type { Step } from './layout'
import type { Calling, Purpose } from './names'

/** What a recipe has to know of the room. Areas in square metres. */
export interface Order {
  area: number
  calling: Calling
  /** Whether the storey has a room for it. */
  hasToiletNear: boolean
}

type Sizes = ReadonlyArray<readonly [value: number, group: Group]>
type Recipe = (order: Order) => Step[]

/** Sizes that are only for rooms from a given area. */
const from = (least: number, area: number, ...sizes: Sizes): Sizes => (area >= least ? sizes : [])
const when = (isWanted: boolean, ...steps: Step[]): Step[] => (isWanted ? steps : [])

// ---------------------------------------------------------------- small pieces, found in many rooms

const inCorner: Judge = (place, layout) => (isInCorner(place) ? 0.4 - 0.2 * toWindow(place, layout) : null)
const plant = (area: number): Step => pick(['plant'], [...from(20, area, [0.8, single('plant', 'olive', 0)]), [0.6, single('plant', 'ficus', 0)]], inCorner)

/** Shelves are deep in the room, where a window does not need to be. */
const shelfWall: Judge = (place, layout) => (isSnug(place) || isCentred(place) ? 0.3 : 0) + 0.1 * toWindow(place, layout) - (sharesDoor(place, layout) ? 0.1 : 0)
const shelves = (area: number): Step => pick(['shelf'], [...from(16, area, [2.9, single('shelf', 'wide')]), [2.3, single('shelf', 'tall')]], shelfWall)

const byWindow: Judge = (place, layout) => 0.9 - 0.3 * toWindow(place, layout)

/** Between a table and the other furniture, in metres, when there is room for it. */
const AIR = 1.2

// ---------------------------------------------------------------- rooms

/** The head against a full wall, light from the side, and a view of the door without being in its way. */
const headWall: Judge = (place, layout) => {
  const { behind, aside } = windowsAround(place, layout)
  return 0.35 * toDoor(place, layout) + (aside ? 0.6 : 0) - (behind ? 2 : 0) - (sharesDoor(place, layout) ? 0.6 : 0) - (isSquare(place, layout) ? 0 : 0.5)
    + (place.group.uses.length === 2 ? (isCentred(place) ? 0.5 : 0) : isSnug(place) ? 0.5 : -0.5)
}

const sleeping: Recipe = ({ area, calling }) => {
  const both = [-1, 1] as const
  const less = calling.isForChild ? 5 : 0
  return [
    pick(['bed-double', 'bed-single'], [
      ...from(16, calling.isForParents ? area : 0, [10.2, bed('bed-double', 'wide', both)]),
      [10 - less, bed('bed-double', 'stands', both)], [9 - less, bed('bed-double', 'usual', both)], [8.3 - less, bed('bed-double', 'narrow', both)],
      ...both.flatMap((side): Sizes => [
        [7 - less, bed('bed-double', 'usual', [side])], [6.6 - less, bed('bed-double', 'narrow', [side])], [calling.isForChild ? 9 : 4.6, bed('bed-single', 'usual', [side])],
      ]),
    ], headWall),
    ...onlyWith(['bed-double', 'bed-single'], [
      pick(['wardrobe'], [...from(15, area, [5, single('wardrobe', 'sliding')]), ...from(10, area, [4.2, single('wardrobe', 'three')]), [3.2, single('wardrobe', 'two')]], (place, layout) => {
        const sleeps = placeOfModel(layout, 'bed-double') ?? placeOfModel(layout, 'bed-single')
        return (isSnug(place) ? 0.5 : 0) - 0.15 * toDoor(place, layout) - (sleeps?.side === place.side ? 0.5 : 0)
      }),
      ...when(calling.isForChild || calling.purposes.includes('working') ? area >= 8 : area >= 13,
        pick(['desk'], [...from(13, area, [2.4, desk()]), [2.1, desk('small')]], byWindow)),
      ...when(area >= 17, pick(['armchair'], ([1, -1] as const).map((side) => [1.9, readingCorner(side)]), byWindow)),
      ...when(area >= 12, plant(0)),
    ]),
  ]
}

/** The sofa with the light at its side, and a wall in front of it that is neither too near nor too far. */
const sofaWall: Judge = (place, layout) => {
  const { behind, aside } = windowsAround(place, layout)
  const depth = depthAhead(place, layout)
  return (aside ? 0.6 : 0) - (behind ? 1 : 0) - Math.max(0, 3 - depth) - 0.25 * Math.max(0, depth - 5.5) + (isCentred(place) ? 0.3 : 0)
    + 0.1 * toDoor(place, layout) - (isSquare(place, layout) ? 0 : 0.8)
}

/** In front of the sofa, where everyone looks. */
const inView: Judge = (place, layout) => {
  const seat = placeOfModel(layout, 'sofa')
  if (!seat?.side || !place.side || dot(seat.side.into, place.side.into) > -0.95) return null
  const way = [place.middle[0] - seat.at[0], place.middle[1] - seat.at[1]] as const
  const [off, away] = [Math.abs(dot(way, seat.side.along)), dot(way, seat.side.into)]
  return off > 1.2 || away < 2.6 || away > 6.5 ? null : 0.5 - off
}

const living: Recipe = ({ area }) => {
  const sides = [1, -1] as const
  return [
    pick(['sofa'], [
      ...from(24, area, [12, lounge({ sofa: 'three', armchairs: [-1, 1], rug: true })]),
      ...from(17, area, ...sides.map((side) => [11, lounge({ sofa: 'three', armchairs: [side], rug: true })] as const)),
      ...from(15, area, ...sides.map((side) => [10, lounge({ sofa: 'three', armchairs: [side], rug: false })] as const), [9.6, lounge({ sofa: 'three', armchairs: [], rug: true })]),
      [9, lounge({ sofa: 'three', armchairs: [], rug: false })],
      ...sides.map((side) => [8.8, lounge({ sofa: 'two', armchairs: [side], rug: false })] as const),
      [8, lounge({ sofa: 'two', armchairs: [], rug: false })],
      ...sides.map((side) => [4, readingCorner(side)] as const),
    ], sofaWall),
    ...onlyWith(['sofa', 'armchair'], [
      pick(['shelf'], [[3.2, single('shelf', 'low')]], inView),
      ...when(area >= 16, { ...shelves(area), gives: ['shelf'] }),
      ...when(area >= 12, pick(['lamp'], [[1.2, single('lamp', 'straight', 0)]], (place, layout) => {
        const seat = placeOfModel(layout, 'sofa')
        return seat && gap(seat.at, place.at) < 2.2 ? 0.4 : null
      })),
      plant(area),
      ...when(area >= 30, pick([], sides.map((side) => [2, readingCorner(side)]), (place, layout) => {
        const seat = placeOfModel(layout, 'sofa')
        return seat && gap(seat.middle, place.middle) < 3.5 ? null : byWindow(place, layout)
      })),
    ]),
  ]
}

/** In the middle of its floor, near the kitchen when that is in the same room, and not on the heels of the sofa or the bed. */
const nearCooking: Judge = (place, layout) => {
  const cooking = placeOfModel(layout, 'kitchen-run')
  return (cooking ? 1 - 0.3 * Math.min(6, gap(cooking.middle, place.middle)) : 0) - Math.max(0, AIR - airAround(place, layout))
}

const TABLES = ['table-rect', 'table-round']

const meals = (area: number, less = 0): Step => pick(TABLES, [
  ...from(18, area, [10.4 - less, table('table-rect', 'rect-large', { sides: 3, ends: 1 })]),
  ...from(13, area, [9.6 - less, table('table-rect', 'rect', { sides: 2, ends: 1 })], [9.3 - less, roundTable('table-round', 'round-large', 6)]),
  [8.8 - less, table('table-rect', 'rect', { sides: 2, ends: 0 })], [8.5 - less, roundTable('table-round', 'round', 4)], [8 - less, table('table-rect', 'rect-small', { sides: 2, ends: 0 })],
], nearCooking, 'open')

/** Where there is no room to walk around a table. */
const smallMeals = (value: number): Step => ({
  gives: TABLES,
  options: [
    ...pick([], [[value, table('table-rect', 'rect', { sides: 2, ends: 0 })], [value, roundTable('table-round', 'round', 4)], [value - 0.4, table('table-rect', 'rect-small', { sides: 2, ends: 0 })]], nearCooking, 'open').options,
    ...pick([], [[value - 0.5, tableFromWall('table-rect', 'rect-small', 2)], [value - 1.5, tableAlongWall('table-rect', 'rect-small', 2)]], nearCooking).options,
  ],
})

const dining: Recipe = ({ area, calling }) => {
  const isAlone = calling.purposes.length === 1
  return [
    area >= 14 ? meals(area) : smallMeals(8),
    ...when(isAlone, ...onlyWith(TABLES, [pick(['shelf'], [[2.8, single('shelf', 'low')]], (place) => (isCentred(place) ? 0.4 : 0)), ...when(area >= 15, shelves(0)), plant(area)])),
  ]
}

const kitchen: Recipe = ({ area, calling }) => {
  const ends = [1, -1] as const
  /** Light on the worktop, and the fridge away from it. */
  const worktop: Judge = (place, layout) => (windowsAround(place, layout).behind ? 0.7 : 0) + (isSnug(place) ? 0.5 : 0) - (sharesDoor(place, layout) ? 0.3 : 0) - (isSquare(place, layout) ? 0 : 0.5)
  return [
    pick(['kitchen-run'], [
      // The oven is on the right of the run: the fridge is better at the other end.
      ...ends.flatMap((end) => ([[12, 'upper'], [11.6, 'low'], [9.4, 'short-upper'], [9, 'short']] as const)
        .map(([value, variant]) => [value - (end === 1 ? 0.5 : 0), kitchenRun(variant, end)] as const)),
      [10, kitchenRun('upper', 0)], [9.6, kitchenRun('low', 0)], [7.4, kitchenRun('short-upper', 0)], [7, kitchenRun('short', 0)],
    ], worktop),
    ...onlyWith(['kitchen-run'], [
      pick(['fridge'], [[3, single('fridge')]], (place, layout) => {
        if (placeOfModel(layout, 'fridge')) return null
        const cooking = placeOfModel(layout, 'kitchen-run')
        return (isSnug(place) ? 0.4 : 0) - (cooking ? 0.5 * gap(cooking.middle, place.middle) : 0)
      }),
      ...when(area >= 8 && !calling.purposes.includes('dining'), area >= 16 ? meals(area, 4) : smallMeals(5)),
    ]),
  ]
}

const bathing: Recipe = ({ area, calling, hasToiletNear }) => {
  const ends = [1, -1] as const
  const less = hasToiletNear ? 2 : 0
  const tub: Step = pick(['bathtub'], [[6.6, single('bathtub', 'built-long')], [6.3, single('bathtub', 'built')]], (place, layout) =>
    (isSnug(place) ? (isCentred(place) ? 1 : 0.5) : -1) + 0.15 * toDoor(place, layout) - (isSquare(place, layout) ? 0 : 0.7))
  // The glass is on the free side: the other one is a wall.
  const washing: Step = {
    gives: ['shower'],
    options: ends.flatMap((glass) => pick([], [...from(4.5, area, [6.4, shower(true, glass)]), [6, shower(false, glass)]], (place, layout) =>
      ((glass === 1 ? place.left : place.right) > 0.06 ? null : (isCentred(place) ? 0.4 : 0) + 0.15 * toDoor(place, layout) - (windowsAround(place, layout).behind ? 1.5 : 0))).options),
  }
  const isSmall = area < 4.2 || calling.hasShowerOnly
  const first: Step = isSmall ? washing : { gives: ['bathtub', 'shower'], options: [...tub.options, ...washing.options.map((option) => ({ ...option, value: option.value - 1.5 }))] }
  return [
    first,
    pick(['sink'], [...from(6.5, area, [5, single('sink', 'double')]), [4.6, single('sink', 'usual')], [3, single('sink', 'small', 0.6)]], (place, layout) =>
      (isCentred(place) || isSnug(place) ? 0.3 : 0) - (windowsAround(place, layout).behind ? 0.5 : 0)),
    // Not what one sees first.
    pick(['wc'], [[4.2 - less, toilet('hung')], [4 - less, toilet('standing')]], (place, layout) => 0.25 * toDoor(place, layout) - (isSquare(place, layout) ? 0 : 0.4)),
    ...when(area >= 8 && !isSmall, { ...washing, options: washing.options.map((option) => ({ ...option, value: option.value - 2 })) }),
    ...when(area >= 9, plant(0)),
  ]
}

const toiletRoom: Recipe = ({ area }) => [
  pick(['wc'], [[10, toilet('hung')], [9.9, toilet('standing')]], (place, layout) => 0.4 * toDoor(place, layout) + (isCentred(place) ? 0.6 : 0)),
  ...onlyWith(['wc'], [pick(['sink'], [...from(3.5, area, [4.3, single('sink', 'usual')]), [4, single('sink', 'small', 0.6)]], (place, layout) => -0.3 * toDoor(place, layout))]),
]

const working: Recipe = ({ area, calling }) => {
  const sides = [1, -1] as const
  const isAlone = calling.purposes.length === 1
  /** Light from the side, and a view of the door. */
  const seat: Judge = (place, layout) => {
    const { behind, aside } = windowsAround(place, layout)
    return (aside ? 0.8 : 0) - (behind ? 0.6 : 0) + 0.2 * toDoor(place, layout) - (sharesDoor(place, layout) ? 0.8 : 0) + (isCentred(place) ? 0.3 : 0) - (isSquare(place, layout) ? 0 : 0.8)
  }
  if (!isAlone) return when(!calling.purposes.includes('sleeping'), pick(['desk'], [[5, desk()], [4.5, desk('small')]], byWindow))
  return [
    {
      gives: ['desk'],
      options: [
        ...pick([], [...from(16, area, ...sides.map((side) => [10.2, deskInRoom('large', side)] as const)), ...from(10, area, ...sides.map((side) => [9.8, deskInRoom('usual', side)] as const))], seat).options,
        ...pick([], [[9, desk()], [8.4, desk('small')]], byWindow).options,
      ],
    },
    shelves(area),
    ...when(area >= 20, pick(TABLES, [[4, table('table-rect', 'rect', { sides: 2, ends: 0 })], [3.8, roundTable('table-round', 'round', 4)]], undefined, 'open')),
    ...when(area >= 13, pick(['armchair'], sides.map((side) => [2, readingCorner(side)]), byWindow)),
    plant(area),
  ]
}

const meeting: Recipe = ({ area }) =>
  [meals(area + 4), ...onlyWith(TABLES, [pick(['shelf'], [[2.6, single('shelf', 'low')]], (place) => (isCentred(place) ? 0.4 : 0)), plant(area)])]

const reading: Recipe = ({ area }) => [
  ...Array.from({ length: area >= 14 ? 3 : 2 }, () => pick(['shelf'], [[3.4, single('shelf', 'wide')], [2.4, single('shelf', 'tall')]], shelfWall)),
  pick(['armchair'], ([1, -1] as const).map((side) => [3, readingCorner(side)]), byWindow),
  ...when(area >= 12, pick(['desk'], [[2.6, desk()]], byWindow)),
  plant(area),
]

/** Coats by the door, and the way through left open. */
const entrance: Recipe = ({ area }) => [
  pick(['wardrobe'], [...from(9, area, [3.4, single('wardrobe', 'three')]), [3, single('wardrobe', 'two')]], (place, layout) => (isSnug(place) ? 0.6 : 0) - 0.1 * toDoor(place, layout)),
  ...when(area >= 7, pick(['shelf'], [[2, single('shelf', 'low')]], (place) => (isCentred(place) ? 0.4 : 0))),
  ...when(area >= 5, plant(0)),
]

const landing: Recipe = ({ area }) => [
  ...when(area >= 7, pick(['armchair'], ([1, -1] as const).map((side) => [2.6, readingCorner(side)]), byWindow)),
  ...when(area >= 4, pick(['shelf'], [[2, single('shelf', 'low')], [1.8, single('shelf', 'tall')]], (place) => (isCentred(place) || isSnug(place) ? 0.3 : 0)), plant(0)),
]

const dressing: Recipe = ({ area }) =>
  Array.from({ length: Math.min(5, Math.max(1, Math.round(area / 2.5))) }, () => pick(['wardrobe'], [[5, single('wardrobe', 'sliding')], [4, single('wardrobe', 'three')], [3, single('wardrobe', 'two')], [1.5, single('shelf', 'tall')]], (place) => (isSnug(place) ? 0.6 : 0)))

const storing: Recipe = ({ area }) =>
  Array.from({ length: Math.min(4, Math.max(1, Math.round(area / 2.5))) }, () => pick(['shelf'], [[4, single('shelf', 'wide')], [2.6, single('shelf', 'tall')]], (place) => (isSnug(place) ? 0.6 : 0)))

const outside: Recipe = ({ area }) => {
  const nearHouse: Judge = (place, layout) => 0.8 - 0.15 * toDoor(place, layout, 6)
  return [
    {
      gives: ['outdoor-table'],
      options: [
        ...pick([], [
          ...from(28, area, [10.4, table('outdoor-table', 'large', { sides: 3, ends: 1, chair: 'arms' })]),
          ...from(16, area, [9.8, table('outdoor-table', 'usual', { sides: 2, ends: 1, chair: 'arms' })]),
          [9.2, table('outdoor-table', 'usual', { sides: 2, ends: 0, chair: 'arms' })], [8.4, table('outdoor-table', 'square', { sides: 1, ends: 1, chair: 'arms' })],
        ], nearHouse, 'open').options,
        ...pick([], [[7.4, bistro()]], nearHouse).options,
        ...pick([], [[4, single('chair', 'arms')]], nearHouse).options,
      ],
    },
    ...when(area >= 14, pick(['sun-lounger'], [...from(18, area, [4, loungers(2)]), [3.2, loungers(1)]], (place, layout) => 0.1 * toDoor(place, layout, 6) + (isSquare(place, layout) ? 0.3 : 0))),
    pick(['plant'], [...from(8, area, [1.6, single('plant', 'olive', 0)]), [1.3, single('plant', 'upright', 0)]], (place) => (isInCorner(place) ? 0.5 : 0)),
    ...when(area >= 10, pick(['plant'], [[1.3, single('plant', 'broad', 0)]], (place) => (isInCorner(place) ? 0.5 : 0))),
  ]
}

export const RECIPES: Record<Purpose, Recipe> = {
  living, dining, kitchen, sleeping, working, bathing, toilet: toiletRoom, entrance, landing, dressing, storing, reading, meeting, outside,
}
