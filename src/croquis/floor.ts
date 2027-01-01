import { shaftOf } from '../core/shaft'
import type { Id, Lift, Point } from '../core/types'
import { bestPlace, fits, groundOf, placesIn } from '../draw/place'
import { stepsOf } from '../draw/plan-stairs'
import { partsOf, region } from '../draw/region'
import type { Mark, Spot } from '../draw/types'
import { flatten, type Polygon } from '../plan'
import { passingOn } from '../plan/passing'
import { boxOf, type Box } from '../plan/polygon'
import { elementsOf } from '../plan/walls'
import { wallsHere, type WallHere } from './envelope'
import { arrow } from './figures'
import { write, writtenHeight, writtenLines, writtenWidth } from './lettering'
import type { Pad } from './pad'
import { roleOf } from './serving'
import { FIELD } from './sketch'
import { roomName, type FloorOf, type Subject } from './subject'
import { halfFlightsTo, stairsFrom, stairsTo, waysOn } from './ways'

/** Height of the names of the rooms, in millimetres. */
const NAME = 2.3
/** Strokes of the cross over a void, and the paper between them, in millimetres. */
const VOID = [2.2, 1.2]
/** A side of a room this close to a wall is closed by it, in metres. */
const TOUCHING = 0.02
/** What a name may cover: rather a step than a way, and neither when there is room. */
const WEIGHT = { step: 3, way: 6 }

<<<<<<< ours
/** One storey cut above its floor: walls in black, serving rooms tinted, and the ways through it. */
export function drawFloor(pad: Pad, subject: Subject, floor: FloorOf, onPaper: (point: Point) => Spot): void {
  const { project } = subject
  const placed = ({ outer, holes }: Polygon) => [outer, ...holes].map((ring) => ring.map(onPaper))
  const walls = wallsHere(project, floor)
  const openings = walls.flatMap((wall) => wall.openings)
  const ways = waysOn(subject, floor, openings.filter(({ id }) => isPass(subject, id)).map(({ polygon }) => polygon)).map((way) => way.map(onPaper))
=======
type OpeningShape = Extract<PlacedWall['shape'], { ok: true }>['openings'][number]

/** One storey cut above its floor: walls in black, serving rooms tinted, and the ways through it. Gives the rooms where no door leads. */
export function drawFloor(pad: Pad, subject: Subject, floor: FloorOf, onPaper: (point: Point) => Spot): Id[] {
  const { project } = subject
  const placed = ({ outer, holes }: Polygon) => [outer, ...holes].map((ring) => ring.map(onPaper))
  const walls = [...placedWalls(project, floor.storey.id)].flatMap(([id, { shape }]) => (shape.ok ? [{ shape, isLow: goesRound(project, floor, id) }] : []))
  const openings = walls.flatMap(({ shape }) => shape.openings)
  const walked = waysOn(subject, floor, openings.filter(({ id }) => isPass(subject, id)).map(({ polygon }) => polygon))
  const ways = walked.ways.map((way) => way.map(onPaper))
>>>>>>> theirs
  const steps = stepsSeen(subject, floor).map(([a, b]) => [onPaper(a), onPaper(b)] as const)
  const names = namesOf(subject, floor, onPaper, steps, ways)

  const gaps = names.map(({ box: { minX, minY, maxX, maxY } }): Spot[] => [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]])
  const tint = (polygon: Polygon) => pad.tone(placed(polygon), 'idea', { angle: 45, strength: 0.75, gaps })
  for (const [id, boundary] of floor.rooms) if (roleOf(subject, id) === 'serving') tint(boundary)
  const shafts = liftsOn(subject, floor).map(({ outline }) => flatten(outline, true))
  for (const outer of shafts) tint({ outer, holes: [] })

  for (const [a, b] of steps) pad.line(a, b, 'thin', { isLoose: false })
  for (const ring of shafts) if (ring.length === 4) {
    const [a, b, c, d] = ring.map(onPaper) as [Spot, Spot, Spot, Spot]
    pad.line(a, c, 'thin', { isLoose: false })
    pad.line(b, d, 'thin', { isLoose: false })
  }
  for (const line of voidsOn(subject, floor)) pad.line(onPaper(line[0]!), onPaper(line.at(-1)!), 'thin', { isLoose: false, dashes: VOID })
  const closed = walls.map(({ outline }) => outline)
  for (const { outer } of floor.rooms.values()) {
    for (const part of partsOf([...outer, outer[0]!], closed, 'outside', TOUCHING)) pad.path(part.map(onPaper), 'thin')
  }
  for (const { outline, isLow } of walls) if (isLow) for (const ring of placed(outline)) pad.path(ring, 'fold', { isClosed: true })
  for (const { path } of elementsOf(project, floor.storey.id, 'railing')) pad.path(flatten(path, false).map(onPaper), 'fold')
  for (const opening of openings) if (isWindow(subject, opening.id)) drawWindow(pad, opening, onPaper)
  const poche = region(walls.filter(({ isLow }) => !isLow).map(({ outline }) => outline), openings.map(({ polygon }) => polygon))
  for (const polygon of poche) pad.fill(placed(polygon))
  const through = passingOn(project, floor.storey.id).through.filter((element) => element.type === 'pillar')
  for (const { outline } of [...elementsOf(project, floor.storey.id, 'pillar'), ...through]) pad.fill([flatten(outline, true).map(onPaper)])

  for (const way of ways) arrow(pad, way, { weight: 'edge', wide: 1.5, head: 3.6 })
  for (const { lines, at } of names) write(pad, lines, at, { size: NAME, align: 'centre' })
  return walked.unreached
}

const kindOf = ({ project }: Subject, id: Id) => {
  const opening = project.elements[id]
  return opening?.type === 'opening' ? opening : null
}
const isWindow = (subject: Subject, id: Id) => {
  const opening = kindOf(subject, id)
  return !!opening && opening.kind !== 'door' && opening.kind !== 'void'
}
/** One goes through the doors, and through the openings that nothing closes. */
const isPass = (subject: Subject, id: Id) => {
  const opening = kindOf(subject, id)
  return !!opening && (opening.kind === 'door' || opening.kind === 'void')
}

/** Both faces of the wall and the glass between them, around the corner too. */
function drawWindow(pad: Pad, { polygon: { outer } }: WallHere['openings'][number], onPaper: (point: Point) => Spot) {
  const ring = outer.map(onPaper)
  // The two short ends are the sides of the opening: what is between them are its faces.
  const sides = ring.map((a, i) => ({ i, length: Math.hypot(ring[(i + 1) % ring.length]![0] - a[0], ring[(i + 1) % ring.length]![1] - a[1]) }))
  const opposite = ring.length / 2
  const first = sides.slice(0, opposite).reduce((best, side) => (side.length + sides[side.i + opposite]!.length < best.length + sides[best.i + opposite]!.length ? side : best))
  if (!Number.isInteger(opposite)) return pad.path(ring, 'thin', { isClosed: true })
  const from = (start: number) => Array.from({ length: opposite }, (_, i) => ring[(start + i) % ring.length]!)
  const [one, other] = [from(first.i + 1), from(first.i + 1 + opposite).reverse()]
  const glass = one.map(([x, y], i): Spot => [(x + other[i]![0]) / 2, (y + other[i]![1]) / 2])
  for (const face of [one, other, glass]) pad.path(face, 'thin')
}

/** The stairs that leave from here, and those that arrive from half a storey away. Where none does, those that arrive are seen from above. */
function stepsSeen(subject: Subject, floor: FloorOf): [Point, Point][] {
  const own = stairsFrom(subject, floor)
  return (own.length > 0 ? [...own, ...halfFlightsTo(subject, floor)] : stairsTo(subject, floor)).flatMap((stair) => {
    const steps = stepsOf(subject.project, stair)
    return steps ? steps.risers.map((at) => steps.across(at) as [Point, Point]) : []
  })
}

/** A lift goes through every storey between its two ends, and as far as the last level that is known when an end is not. */
const liftsOn = ({ project }: Subject, { level }: FloorOf): Lift[] => Object.values(project.elements).filter((element): element is Lift => {
  if (element.type !== 'lift') return false
  const { low, high } = shaftOf(project, element)
  const inside = level + 1
  return !!low && !!high && low.height <= inside && (high.height > inside || (high.level !== undefined && high.height >= level))
})

/** A cross over each void, from corner to corner. */
const voidsOn = ({ project }: Subject, { rooms }: FloorOf): Point[][] => [...rooms].flatMap(([id, boundary]) => {
  const room = project.elements[id]
  if (room?.type !== 'room' || room.use !== 'void') return []
  const { minX, minY, maxX, maxY } = boxOf(boundary.outer)
  return [...partsOf([[minX, minY], [maxX, maxY]], [boundary], 'inside'), ...partsOf([[minX, maxY], [maxX, minY]], [boundary], 'inside')]
})

interface Name {
  lines: string[]
  at: Spot
  box: Box
}

/** Each name in the emptiest part of its room, on one line or on two. A name that has no room is left out. */
function namesOf({ project }: Subject, floor: FloorOf, onPaper: (point: Point) => Spot, steps: readonly (readonly [Spot, Spot])[], ways: readonly Spot[][]): Name[] {
  const ground = groundOf({ minX: 0, minY: 0, maxX: FIELD.width, maxY: FIELD.height })
  const line = (points: readonly Spot[]): Mark => ({ kind: 'line', ink: 'text', points: [...points], closed: false })
  ground.add(steps.map(line), WEIGHT.step)
  ground.add(ways.map(line), WEIGHT.way)
  return [...floor.rooms].flatMap(([id, { outer, holes }]): Name[] => {
    const name = roomName(project, id)
    if (!name) return []
    const room: Polygon = { outer: outer.map(onPaper), holes: holes.map((hole) => hole.map(onPaper)) }
    const box = boxOf(room.outer)
    const middle: Spot = [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2]
    const found = [[name], writtenLines(name, NAME, writtenWidth(name, NAME) * 0.65)].flatMap((lines, turn) => {
      const size: Spot = [Math.max(...lines.map((text) => writtenWidth(text, NAME))) + 2, writtenHeight(lines.length, NAME) + 1.2]
      const around = ([x, y]: Spot): Box => ({ minX: x - size[0] / 2, maxX: x + size[0] / 2, minY: y - size[1] / 2, maxY: y + size[1] / 2 })
      const best = bestPlace(placesIn(box, 1), middle, (place) => (fits(around(place), room) ? ground.under(around(place)) : null), 0.4)
      return best ? [{ lines, weight: best.weight + turn * 3, box: around(best.place), at: [best.place[0], best.place[1] + size[1] / 2 - 0.6 - NAME] as Spot }] : []
    }).sort((a, b) => a.weight - b.weight)[0]
    return found ? [found] : []
  })
}
