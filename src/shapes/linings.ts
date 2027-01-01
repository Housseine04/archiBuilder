import type { Id, Room } from '../core/types'
import { groupBy } from '../core/values'
import { aboveCeiling, belowCeiling } from '../roofs'
import { isOver, type Around, type Passage } from './around'
import { SKIN } from './display'
import { across, type Block, type Kit, type Part, type Volume } from './kit'
import { shapeOf } from './reading'
import { lowered, takenBy } from './roofs'
import type { Plate } from './storeys'
import type { Piece, Shape } from './types'

/** Two heights that differ by less are flush: there is no step between them. */
const FLUSH = 0.03

const lining = (finish: Id | null, volume: Volume | null): Piece | null => volume && { role: 'lining', finish, ...volume }

/**
 * The finishes chosen for a room, as thin skins in front of the surfaces that it sees. Each room has its own, so the two
 * faces of a partition never mix. Without a closed boundary there is none.
 */
export function makeLining(room: Room, around: Around | null, kit: Kit): Shape {
  const { walls, ceiling } = room.finishes ?? {}
  const floor = room.use === 'void' ? undefined : room.finishes?.floor
  if (!around) return shapeOf(room, [])
  return shapeOf(room, [
    ...(floor === undefined ? [] : onPlates(floor, floorParts(around), kit)),
    ...(walls === undefined ? [] : [lining(walls, wallSkin(around, { onFloor: floor !== undefined, onCeiling: ceiling !== undefined }, kit))]),
    ...(ceiling === undefined ? [] : [...onPlates(ceiling, ceilingParts(around), kit), ...underSlopes(ceiling, around, kit)]),
  ])
}

/** On the walls and around their openings. It stands on the lining of the floor and ends at the one of the ceiling, so that an edge shows there. */
function wallSkin({ boundary, walls, passages, floors, covers, above, slopes }: Around, linings: { onFloor: boolean; onCeiling: boolean }, kit: Kit): Volume | null {
  const [low, high] = [Math.min(...walls.map((wall) => wall.low)) - 1, Math.max(...walls.map((wall) => wall.high)) + 1]
  const inner: Block = { polygons: [boundary], wider: -SKIN, low, high }
  const alike = groupBy(walls, (wall) => `${wall.low} ${wall.high}`)
  return kit.compose([
    ...[...alike.values()].map((group): Part => ({
      block: { polygons: group.map(({ polygon }) => polygon), wider: SKIN, within: [boundary], low: group[0]!.low, high: group[0]!.high }, without: [inner],
    })),
    ...passages.map(({ reveals, beside: [low, high] }): Part => ({ block: { polygons: reveals, low, high }, without: [] })),
  ], [
    ...passages.map((passage): Block => ({
      polygons: [passage.clear],
      low: floors.some((floor) => isFlush(passage.low, floor.high)) ? low : passage.isOnLedge ? passage.low : passage.low + SKIN,
      high: covers.some((cover) => isFlush(passage.high, cover.low)) ? high : passage.high - SKIN,
    })),
    ...floors.map((floor): Block => ({ polygons: [floor.polygon], low, high: linings.onFloor ? floor.high + SKIN : floor.high })),
    ...(linings.onCeiling ? covers.map((cover): Block => ({ polygons: [cover.polygon], low: cover.low - SKIN, high: cover.low })) : []),
    // Inside a floor it is hidden, and it has to stay there: it goes as high as the wall when the floor above is taken away.
    ...covers.map((cover): Block => ({ polygons: [cover.polygon], low: cover.high - SKIN, high })),
    ...above.filter(({ level }) => level < high - 1).map(({ polygon, level }): Block => ({ polygons: [polygon], wider: SKIN, low: level, high })),
    ...takenBy(linings.onCeiling ? slopes.map((roof) => ({ ...roof, ceiling: lowered(roof.ceiling, SKIN) })) : slopes, high),
  ])
}

const isFlush = (a: number, b: number) => Math.abs(a - b) <= FLUSH

interface Carried {
  plate: Plate
  part: Part
}

function floorParts({ boundary, passages, floors }: Around): Carried[] {
  return floors.map((plate, i) => ({
    plate,
    part: {
      block: { polygons: [boundary, ...through(passages.filter(({ low }) => isFlush(low, plate.high)))], within: [plate.polygon], low: plate.high, high: plate.high + SKIN },
      without: floors.slice(0, i).map(({ polygon }) => across(polygon, plate.high)),
    },
  }))
}

function ceilingParts({ boundary, passages, covers, above }: Around): Carried[] {
  return covers.map((plate, i) => ({
    plate,
    part: {
      block: { polygons: [boundary, ...through(passages.filter(({ high }) => isFlush(high, plate.low)))], within: [plate.polygon], low: plate.low - SKIN, high: plate.low },
      without: [
        ...covers.slice(0, i).map(({ polygon }) => across(polygon, plate.low)),
        ...above.filter(({ level }) => isOver(level, plate.low)).map(({ polygon }) => ({ ...across(polygon, plate.low), wider: SKIN })),
      ],
    },
  }))
}

/** The ceiling of a room under sloped roofs, where neither a floor nor a room of a higher storey is between them. */
function underSlopes(finish: Id, { boundary, covers, above, slopes }: Around, kit: Kit): Array<Piece | null> {
  return slopes.map(({ storey, ceiling, windows, lowest, highest }) => {
    const [low, high] = [lowest - 1, highest + 1]
    const made = lining(finish, kit.carve({ polygons: [boundary], within: ceiling.map(({ polygon }) => polygon), low, high }, [
      aboveCeiling({ ceiling }, high + 1), belowCeiling({ ceiling: lowered(ceiling, SKIN) }, low - 1),
      { polygons: windows, low, high },
      ...covers.map((cover): Block => ({ polygons: [cover.polygon], low: cover.low, high })),
      ...above.map(({ polygon, level }): Block => ({ polygons: [polygon], wider: SKIN, low: level, high })),
    ]))
    return made && { ...made, carrier: { storey, isRoof: true } }
  })
}

/** Under a door, the floors of two rooms meet in the thickness of the wall. */
const through = (passages: readonly Passage[]) => passages.flatMap(({ reveals }) => reveals)

function onPlates(finish: Id, parts: readonly Carried[], kit: Kit): Array<Piece | null> {
  const carried = groupBy(parts, ({ plate }) => `${plate.storey}/${plate.isRoof}`)
  return [...carried.values()].map((group) => {
    const { storey, isRoof } = group[0]!.plate
    const made = lining(finish, kit.compose(group.map(({ part }) => part), []))
    return made && { ...made, carrier: { storey, isRoof } }
  })
}
