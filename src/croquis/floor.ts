import type { Id, Lift, Point } from '../core/types'
import { heightOf } from '../core/values'
import { bestPlace, fits, groundOf, placesIn } from '../draw/place'
import { stepsOf } from '../draw/plan-stairs'
import { region } from '../draw/region'
import type { Mark, Spot } from '../draw/types'
import { flatten, type Polygon } from '../plan'
import { boxOf, type Box } from '../plan/polygon'
import { elementsOf } from '../plan/walls'
import { placedWalls, type PlacedWall } from '../shapes/storeys'
import { goesRound } from './envelope'
import { arrow } from './figures'
import { write, writtenHeight, writtenLines, writtenWidth } from './lettering'
import type { Pad } from './pad'
import { roleOf } from './serving'
import { FIELD } from './sketch'
import { roomName, type FloorOf, type Subject } from './subject'
import { stairsFrom, stairsTo, waysOn } from './ways'

/** Height of the names of the rooms, in millimetres. */
const NAME = 2.3
/** What a name may cover: rather a step than a way, and neither when there is room. */
const WEIGHT = { step: 3, way: 6 }

type OpeningShape = Extract<PlacedWall['shape'], { ok: true }>['openings'][number]

/** One storey cut above its floor: walls in black, serving rooms tinted, and the ways through it. Gives the rooms where no door leads. */
export function drawFloor(pad: Pad, subject: Subject, floor: FloorOf, onPaper: (point: Point) => Spot): Id[] {
  const { project } = subject
  const placed = ({ outer, holes }: Polygon) => [outer, ...holes].map((ring) => ring.map(onPaper))
  const walls = [...placedWalls(project, floor.storey.id)].flatMap(([id, { shape }]) => (shape.ok ? [{ shape, isLow: goesRound(project, floor, id) }] : []))
  const openings = walls.flatMap(({ shape }) => shape.openings)
  const walked = waysOn(subject, floor, openings.filter(({ id }) => isPass(subject, id)).map(({ polygon }) => polygon))
  const ways = walked.ways.map((way) => way.map(onPaper))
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
  for (const { shape, isLow } of walls) if (isLow) for (const ring of placed(shape.outline)) pad.path(ring, 'fold', { isClosed: true })
  for (const { path } of elementsOf(project, floor.storey.id, 'railing')) pad.path(flatten(path, false).map(onPaper), 'fold')
  for (const opening of openings) if (isWindow(subject, opening.id)) drawWindow(pad, opening, onPaper)
  const poche = region(walls.filter(({ isLow }) => !isLow).map(({ shape }) => shape.outline), openings.map(({ polygon }) => polygon))
  for (const polygon of poche) pad.fill(placed(polygon))
  for (const { outline } of elementsOf(project, floor.storey.id, 'pillar')) pad.fill([flatten(outline, true).map(onPaper)])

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
function drawWindow(pad: Pad, { polygon: { outer } }: OpeningShape, onPaper: (point: Point) => Spot) {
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

/** The stairs that leave from here. Where none does, those that arrive are seen from above. */
function stepsSeen(subject: Subject, floor: FloorOf): [Point, Point][] {
  const own = stairsFrom(subject, floor)
  return (own.length > 0 ? own : stairsTo(subject, floor)).flatMap((stair) => {
    const steps = stepsOf(subject.project, stair)
    return steps ? steps.risers.map((at) => steps.across(at) as [Point, Point]) : []
  })
}

/** A lift goes through every storey between its two heights. */
const liftsOn = ({ project }: Subject, { level }: FloorOf): Lift[] => Object.values(project.elements).filter((element): element is Lift => {
  if (element.type !== 'lift') return false
  const [base, top] = [heightOf(project, element.base), heightOf(project, element.top)]
  return base !== undefined && top !== undefined && base <= level + 1 && top > level + 1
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
