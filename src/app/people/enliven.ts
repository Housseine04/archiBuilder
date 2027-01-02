import { floorUnder } from '../../core/solids'
import type { Command, Id, Item, Point, Project, Room, Wall } from '../../core/types'
import { find } from '../../core/values'
import { callingOf, type Purpose } from '../../edit/furnish/names'
import { isInside, isOn, overlap, rectangle, type Shape } from '../../edit/furnish/shapes'
import { spaceOf, type Space } from '../../edit/furnish/space'
import { angleOf, cleaned, from, gap, leftOf, minus, nearest, nearestOn, towards, wholeTurn } from '../../edit/plane'
import { footprint, placeOf, sceneOf } from '../../edit/scene'
import { heightOfLand } from '../../ground/at'
import type { Land } from '../../ground/types'
import { isPerson, personOf, seatsAround, type Person } from '../../library'
import { boxOf, contains } from '../../plan/polygon'

/** How a scene is composed, in metres. */
const LAYOUT = {
  /** Free floor around someone who stands. */
  air: 0.12,
  /** Between two people who talk. */
  apart: 1.05,
  /** From a door to someone who comes in, or who looks out from a terrace. */
  ahead: { entrance: 1.5, outside: 2.2 },
  /** Of someone who arrives: from the door to where he is looked for first, then how far back and aside, and how wide the way to the door is. */
  arriving: { first: 2.4, last: 5, aside: [0, 0.8, -0.8, 1.6, -1.6], way: 0.4 },
  /** Between the ground outside and the height that someone is drawn at. Beyond it, he would float or sink. */
  threshold: 0.2,
  /** From someone who stands to the sofa that he talks to. */
  toSofa: 1.7,
  /** How much of a foot may go under a low table. */
  under: 0.06,
  /** Places are tried on a grid. */
  step: 0.2,
}

/** A few people give the scale. More would hide the building. */
const ROOMS: ReadonlyArray<{ purpose: Purpose; most: number }> = [
  { purpose: 'entrance', most: 1 }, { purpose: 'living', most: 2 }, { purpose: 'dining', most: 1 }, { purpose: 'outside', most: 2 },
]

/** Colours for the first garment of a figure that is already in the scene. */
const OTHERS = ['#a9705a', '#4d6370', '#5f6f5c', '#8d5344']

type Placed = Pick<Item, 'model' | 'variant' | 'colour' | 'at' | 'rotation'>

/** How high the ground is outside, at a place. Null where nobody can stand on it. */
export type Outside = (at: Point) => number | null

/** The ground as the maquette shows it: the land of the architect where there is one, and nothing to stand on where it was dug. */
export const outsideOf = (land: Land | null): Outside => (at) => {
  const dug = land?.dug
  if (dug && [0, 1].every((axis) => at[axis]! >= dug.from[axis]! && at[axis]! <= dug.to[axis]!)) return null
  return land ? heightOfLand(land, at) : 0
}

interface Stage {
  project: Project
  room: Room
  outside: Outside
  space: Space
  furniture: Item[]
  /** Where the people of this room already are. */
  taken: Shape[]
  /** The next look of a figure, which nobody in the scene has yet. */
  cast(person: Person): Pick<Placed, 'variant' | 'colour'>
}

/**
 * Puts a few people where they make sense: someone who comes in, a conversation around the sofa or the table, someone on the terrace.
 * The same building always gets the same people. A room where someone is already is left as it is. Null when nobody can be added.
 * Without `outside`, the ground is flat at 0,00.
 */
export function enliven(drawn: Project, outside: Outside = () => 0): { label: string; commands: Command[] } | null {
  // Doors, sofas and rooms are always met in the same order, whatever was drawn first.
  const project = { ...drawn, elements: Object.fromEntries(Object.entries(drawn.elements).sort(([a], [b]) => (a < b ? -1 : 1))) }
  const cast = casting()
  const left = new Map(ROOMS.map(({ purpose, most }) => [purpose, most]))
  const commands = roomsOf(project).flatMap((room): Command[] => {
    const purpose = ROOMS.map(({ purpose }) => purpose).find((one) => callingOf(room).purposes.includes(one) && left.get(one)! > 0)
    const space = purpose && spaceOf(project, room)
    if (!space) return []
    const items = Object.values(project.elements).filter((element): element is Item => element.type === 'item' && element.storey === room.storey && isOn(space.floor, footprint(element)) && space.isOwn(element.at))
    const isLively = items.some(({ model }) => isPerson(model))
    const people = isLively ? [] : SCENES[purpose]!({ project, room, outside, space, furniture: items, taken: [], cast })
    if (isLively || people.length > 0) left.set(purpose, left.get(purpose)! - 1)
    return added(project, room, people)
  })
  return commands.length > 0 ? { label: 'Animer la scène', commands } : null
}

/** From the lowest storey up. The void over a living room has no floor to stand on. */
function roomsOf(project: Project): Room[] {
  const rank = ({ storey }: Room) => find(project.storeys, storey)!.order
  return Object.values(project.elements).filter((element): element is Room => element.type === 'room' && element.use !== 'void').sort((a, b) => rank(a) - rank(b))
}

function casting(): Stage['cast'] {
  const seen = new Map<string, number>()
  const builds = new Map<string, number>()
  return ({ id, variants }) => {
    const times = seen.get(id) ?? 0
    seen.set(id, times + 1)
    const build = variants.map((one) => one.id).reduce((best, one) => ((builds.get(one) ?? 0) < (builds.get(best) ?? 0) ? one : best))
    builds.set(build, (builds.get(build) ?? 0) + 1)
    return { variant: build, ...(times > 0 && { colour: OTHERS[(times - 1) % OTHERS.length]! }) }
  }
}

function added(project: Project, { id: room, storey }: Room, people: readonly Placed[]): Command[] {
  let count = 0
  const newId = (): Id => {
    do count++
    while (find(project.elements, `${room}-person-${count}`))
    return `${room}-person-${count}`
  }
  return people.map(({ at, ...person }) => ({ do: 'add', to: 'elements', entry: { id: newId(), type: 'item', storey, ...person, at: cleaned(at) } }))
}

// ---------------------------------------------------------------- scenes

type Door = Space['ways'][number]

const SCENES: Partial<Record<Purpose, (stage: Stage) => Placed[]>> = {
  entrance: (stage) => {
    const { project, room, space } = stage
    const walls = Object.values(project.elements).filter((element): element is Wall => element.type === 'wall' && element.storey === room.storey)
    const isFront = ({ at, isDoor }: Door) => isDoor && nearest(walls, Infinity, (wall) => Math.min(...placeOf(project, wall).edges.map((edge) => nearestOn(at, edge.from, edge.to).gap)))?.external
    const door = space.ways.find(isFront)
    return door ? [...alone(stage, 'person-bag', from(door.at, door.into, LAYOUT.ahead.entrance), facing(door.into)), ...arriving(stage, door)] : []
  },
  living: (stage) => {
    const [seated] = sitting(stage, 'person-sofa', 1)
    if (!seated) return talking(stage, stage.room.at)
    const towards = (at: Point) => facing(minus(seated.at, at))
    const ahead = from(seated.at, lookOf(seated.rotation), LAYOUT.toSofa)
    return [seated, ...standing(stage, 'person-talking', (at) => gap(at, ahead), towards)]
  },
  dining: (stage) => sitting(stage, 'person-table', 2),
  outside: (stage) => {
    const { space, room } = stage
    const [door] = space.ways
    const at = door ? from(door.at, door.into, LAYOUT.ahead.outside) : room.at
    const pair = talking(stage, at)
    return pair.length > 0 ? pair : alone(stage, 'person-standing', at, door ? facing(door.into) : space.rotation)
  },
}

/** A person at 0 degrees looks towards -y. */
const facing = (direction: Point): number => Math.round(wholeTurn(angleOf(direction) + 90)) % 360
const lookOf = (rotation: number): Point => [Math.sin((rotation * Math.PI) / 180), -Math.cos((rotation * Math.PI) / 180)]

const alone = (stage: Stage, model: Id, near: Point, rotation: number): Placed[] => standing(stage, model, (at) => gap(at, near), () => rotation)

/**
 * One person outside, who walks to the front door: on the ground, with no wall on the way.
 * Nobody when someone is there already, or when there is no such place.
 */
function arriving({ project, room, outside, cast }: Stage, { at: door, into }: Door): Placed[] {
  const { outlines, placed, shell } = sceneOf(project, room.storey)
  const person = personOf('person-walking')!
  const [width, depth] = person.sizeOf()
  const rotation = facing(into)
  const walls = [...outlines().values()]
  const solid = [...walls, ...placed.flatMap(({ type, body }) => (body && ['item', 'lift', 'pillar', 'stair'].includes(type) ? [body] : []))]
  // The way goes through the wall of the door, and through no other.
  const inWay = walls.filter((wall) => !contains(wall, from(door, into, -0.01)))
  const { first, last, aside, way } = LAYOUT.arriving
  for (let back = first; back <= last; back += LAYOUT.step) {
    for (const beside of aside) {
      const at = from(from(door, into, -back), leftOf(into), beside)
      const shape = rectangle(at, width + 2 * LAYOUT.air, depth + 2 * LAYOUT.air, rotation)
      if (shell().some(({ outer }) => contains({ outer, holes: [] }, at)) || solid.some((one) => isOn(one, shape))) continue
      const ground = outside(at)
      if (ground === null || Math.abs(ground - (floorUnder(project, { storey: room.storey, at }) ?? 0)) > LAYOUT.threshold) continue
      const path = rectangle(from(at, towards(at, door), gap(at, door) / 2), gap(at, door), way, angleOf(towards(at, door)))
      if (inWay.some((wall) => isOn(wall, path))) continue
      const isMet = Object.values(project.elements).some((one) => one.type === 'item' && one.storey === room.storey && isPerson(one.model) && gap(one.at, at) < LAYOUT.arriving.first)
      return isMet ? [] : [{ model: person.id, ...cast(person), at, rotation }]
    }
  }
  return []
}

/** One person on the free floor, where `far` is the least. */
function standing(stage: Stage, model: Id, far: (at: Point) => number, turn: (at: Point) => number): Placed[] {
  const person = personOf(model)!
  const look = stage.cast(person)
  const [width, depth] = person.sizeOf(look.variant)
  const place = freePlace(stage, [width, depth], far, (at) => [turn(at)])
  if (!place) return []
  stage.taken.push(rectangle(place.at, width, depth, place.rotation))
  return [{ model, ...look, ...place }]
}

/** Two people face to face. */
function talking(stage: Stage, near: Point): Placed[] {
  const pair = ['person-talking', 'person-standing'].map((model) => ({ model, person: personOf(model)! }))
  const looks = pair.map(({ person }) => stage.cast(person))
  const sizes = pair.map(({ person }, i) => person.sizeOf(looks[i]!.variant))
  const width = Math.max(...sizes.map(([wide]) => wide))
  const depth = LAYOUT.apart + sizes.reduce((sum, [, deep]) => sum + deep / 2, 0)
  const { rotation } = stage.space
  const place = freePlace(stage, [width, depth], (at) => gap(at, near), () => [rotation + 90, rotation])
  if (!place) return []
  return pair.map(({ model }, i) => {
    const turn = wholeTurn(place.rotation + 180 * i)
    return { model, ...looks[i]!, at: from(place.at, lookOf(turn), -LAYOUT.apart / 2), rotation: turn }
  })
}

/** People on free seats. Their feet and the seats of the others stay free. */
function sitting(stage: Stage, model: Id, most: number): Placed[] {
  const { furniture, space, taken } = stage
  const person = personOf(model)!
  const found: Placed[] = []
  const isOverTable = person.sits!.on === 'table'
  const width = (item: Item) => Math.max(...footprint(item).map((corner) => gap(corner, footprint(item)[0]!)))
  const seats = [...furniture].sort((a, b) => width(b) - width(a))
  while (found.length < most && seats.length > 0) {
    // The largest sofa first, then the seat that is the most in front of the one who sits already.
    const [first] = found
    const opposite = first && from(first.at, lookOf(first.rotation), LAYOUT.toSofa)
    const seat = opposite ? seats.reduce((best, one) => (gap(one.at, opposite) < gap(best.at, opposite) ? one : best)) : seats[0]!
    seats.splice(seats.indexOf(seat), 1)
    const [wide, deep] = person.sizeOf()
    const seated = seatsAround(person, undefined, [seat], seat.at, Infinity).find(({ at, rotation }) => {
      const own = rectangle(at, wide - LAYOUT.under, deep - 2 * LAYOUT.under, rotation)
      const around = furniture.filter((item) => item !== seat && item.model !== 'rug' && overlap(own, footprint(item)))
      return !taken.some((shape) => overlap(shape, own)) && isInside(space.floor, own)
        && (isOverTable ? around.length > 0 && around.every(({ model }) => model.startsWith('table')) : around.length === 0)
    })
    if (!seated) continue
    const look = stage.cast(person)
    const { at, rotation } = seatsAround(person, look.variant, [seat], seated.at, Infinity)[0]!
    taken.push(rectangle(at, ...bounds(person, look.variant), rotation))
    found.push({ model, ...look, at, rotation: wholeTurn(rotation) })
  }
  return found
}

const bounds = (person: Person, variant: string | undefined): [number, number] => {
  const [width, depth] = person.sizeOf(variant)
  return [width, depth]
}

/** On the free floor: not in a wall, in front of a door, on a stair, over a hole nor in the furniture. */
function freePlace({ space, taken }: Stage, [width, depth]: readonly [number, number], far: (at: Point) => number, turns: (at: Point) => number[]): { at: Point; rotation: number } | null {
  const { floor, clear, solids, voids, isOwn } = space
  const { minX, minY, maxX, maxY } = boxOf(floor.outer)
  const blocked = [...clear, ...solids, ...taken]
  const places: Array<{ at: Point; rotation: number; cost: number }> = []
  for (let x = minX + LAYOUT.step / 2; x < maxX; x += LAYOUT.step) {
    for (let y = minY + LAYOUT.step / 2; y < maxY; y += LAYOUT.step) for (const rotation of turns([x, y])) places.push({ at: [x, y], rotation, cost: far([x, y]) })
  }
  places.sort((a, b) => a.cost - b.cost)
  const place = places.find(({ at, rotation }) => {
    const shape = rectangle(at, width + 2 * LAYOUT.air, depth + 2 * LAYOUT.air, rotation)
    return isInside(floor, shape) && isOwn(at) && !blocked.some((other) => overlap(shape, other)) && !voids.some((hole) => isOn(hole, shape))
  })
  return place ? { at: place.at, rotation: place.rotation } : null
}
