import { elementName } from '../../core/french'
import type { Element, Id, Opening, Path, Point, SectionLine, Wall } from '../../core/types'
import { find, resolve } from '../../core/values'
import { middleOfArc } from '../arc'
import { given } from '../change'
import { measure, sectionMarks } from '../ghost'
import { MARK, MOST_SIDES } from '../limits'
import { openingProblem, settled, wallUnder } from '../openings'
import { angleOf, dot, from as going, gap, minus, ofAngle, plus, towards } from '../plane'
import { footprint, halfWidth, placeAlong, placeOf, pointOn, sidesOfWall, type Scene, type Side } from '../scene'
import { sidesSeen } from '../seen'
import { snap, snapMarks, type Aim, type Line } from '../snap'
import type { Overlay, Touch } from '../types'
import { namesOf, theElement } from '../words'
import { bendHandles, bending, isBendable, middleOfSide, type Bendable } from './bend'
import { asideFigures, figuresOf, type Figures } from './figures'
import { leaningOf, standing, turnTowards } from './items'
import { isClosed, isShaped, ringsOf, shifted, shiftedLine, withPoint, withRing, withSide, type Shaped } from './rings'
import { shiftOf, squareTo } from './shift'
import { isHeld, pullCorner, pullSides, sideNear, wallProblem, wallsAt, withOpenings } from './walls'

/** What the hand has taken. */
export type Grab =
  /** The ends of walls that meet at a place. */
  | { kind: 'corner'; at: Point }
  | { kind: 'point'; id: Id; ring: number; index: number }
  | { kind: 'side'; id: Id; ring: number; index: number }
  /** The middle of a side of a wall, of a railing or of a limit, to bend it. */
  | { kind: 'bend'; id: Id; index: number }
  | { kind: 'turn'; id: Id }
  /** All that is selected. */
  | { kind: 'whole' }

export interface Handle {
  at: Point
  shape: 'point' | 'side' | 'turn' | 'bend'
  grab: Grab
}

/** What the project becomes if the hand lets go now. */
export interface Change extends Figures {
  label: string
  elements: Element[]
  sections: SectionLine[]
  /** Why it cannot be kept. */
  problem: string | null
  /** What the architect should know, and that does not prevent it. */
  notice?: string | undefined
}

const nothing = { sections: [], problem: null, marks: [], entries: [] }

/** What can be pulled of the only thing that is selected. */
export function handlesOf(scene: Scene, selected: readonly Id[]): Handle[] {
  const { project } = scene
  const [id, ...others] = selected
  if (id === undefined || others.length > 0) return []
  const section = find(project.sections, id)
  const element = find(project.elements, id)
  if (!element) return section ? [section.from, section.to].map((at, index) => ({ at, shape: 'point', grab: { kind: 'point', id, ring: 0, index } })) : []
  const bends = isBendable(element) ? bendHandles(scene, element).map((at, index): Handle => ({ at, shape: 'bend', grab: { kind: 'bend', id, index } })) : []
  if (element.type === 'wall') {
    const { points, bulges } = element.path
    return [
      ...points.map((at): Handle => ({ at, shape: 'point', grab: { kind: 'corner', at } })),
      ...points.slice(1).map((to, index): Handle => ({ at: middleOfArc({ from: points[index]!, to, bulge: bulges?.[index] ?? 0 }), shape: 'side', grab: { kind: 'side', id, ring: 0, index } })),
      ...bends,
    ]
  }
  if (element.type === 'item') {
    const front = ofAngle(element.rotation - 90)
    const depth = Math.max(...footprint(element).map((corner) => dot(minus(corner, element.at), front)))
    return [{ at: going(element.at, front, depth + MARK.handle), shape: 'turn', grab: { kind: 'turn', id } }]
  }
  if (!isShaped(element)) return []
  return ringsOf(element).flatMap(({ points, bulges }, ring) => [
    ...points.map((at, index): Handle => ({ at, shape: 'point', grab: { kind: 'point', id, ring, index } })),
    ...(isClosed(element) ? points.map((from, index): Handle => ({ at: middleOfArc({ from, to: points[(index + 1) % points.length]!, bulge: bulges?.[index] ?? 0 }), shape: 'side', grab: { kind: 'side', id, ring, index } })) : bends),
  ])
}

/** What a hand that pressed somewhere does to the project, for each place where it goes. */
export function movementOf(scene: Scene, selected: readonly Id[], grab: Grab, press: Touch): (hand: Touch) => Change {
  const { project } = scene
  const element = 'id' in grab ? find(project.elements, grab.id) : undefined
  switch (grab.kind) {
    case 'corner': return cornerMovement(scene, grab.at, press)
    case 'turn': return turnMovement(scene, element as Extract<Element, { type: 'item' }>)
    case 'bend': return bendMovement(scene, element as Bendable, grab.index, press)
    case 'side':
      if (element?.type === 'wall') return sideMovement(scene, [sidesOfWall(element)[grab.index]!], press)
      return outlineSideMovement(scene, element as Shaped, grab, press)
    case 'point': return element ? pointMovement(scene, element as Shaped, grab, press) : sectionEndMovement(scene, find(project.sections, grab.id)!, grab.index, press)
    case 'whole': return wholeMovement(scene, selected, press)
  }
}

/** The hand stays as far from what it pulls as it was when it took it. */
const carried = (hand: Touch, press: Touch, at: Point): Touch => ({ ...hand, at: plus(at, minus(hand.at, press.at)) })

function wallChange(scene: Scene, walls: readonly Wall[], areParallel: boolean): Pick<Change, 'elements' | 'problem' | 'notice'> {
  const elements = withOpenings(scene, walls)
  return { elements, problem: wallProblem(scene, walls, areParallel), notice: misfit(scene, walls, elements) }
}

/** An opening that no longer has its place once its wall has changed. */
function misfit(scene: Scene, walls: readonly Wall[], elements: readonly Element[]): string | undefined {
  for (const wall of walls) {
    const place = placeOf(scene.project, wall)
    for (const opening of scene.openings.get(wall.id) ?? []) {
      const now = (elements.find(({ id }) => id === opening.id) ?? opening) as Opening
      const [from, width] = [resolve(scene.project, now.position), resolve(scene.project, now.width) ?? 0]
      if (from !== undefined && (from < -1e-4 || from + width > place.length + 1e-4)) return `Attention : ${elementName(scene.project, now)} ne tiendra plus dans son mur.`
    }
  }
  return undefined
}

function cornerMovement(scene: Scene, at: Point, press: Touch): (hand: Touch) => Change {
  const here = wallsAt(scene, at)
  const pull = pullCorner(scene, at)
  const sides = here.flatMap(({ wall, indexes }) => sidesOfWall(wall).filter(({ index }) => indexes.includes(index) || indexes.includes(index + 1)))
  const aim: Aim = {
    isWall: true, left: at, moving: new Set(here.map(({ wall }) => wall.id)),
    // Along its own line, a wall changes its length and not its angle.
    tracks: sides.map(({ from, to, direction }): Line => (gap(from, at) < gap(to, at) ? { at: to, direction } : { at: from, direction })),
  }
  return (hand) => {
    const held = snap(scene, carried(hand, press, at), aim)
    const walls = pull(held.at)
    return {
      ...nothing, label: here.length > 1 ? 'Déplacer un angle' : "Déplacer l'extrémité d'un mur", ...wallChange(scene, walls, false),
      marks: [...lengthsOf(scene, walls, held.at), ...snapMarks(held)],
    }
  }
}

/** The lengths of the sides of walls that touch a place. */
const lengthsOf = (scene: Scene, walls: readonly Wall[], at: Point): Overlay[] => walls.flatMap((wall) => {
  const sides = sidesOfWall(wall)
  return sidesSeen(scene, wall, walls).filter((_, i) => gap(sides[i]!.from, at) < 1e-6 || gap(sides[i]!.to, at) < 1e-6).map(({ from, to }) => measure(from, to))
})

/** Walls that go aside. Those that are held by others only move square to themselves. */
function sideMovement(scene: Scene, sides: readonly Side[], press: Touch): (hand: Touch) => Change {
  const walls = [...new Set(sides.map(({ wall }) => wall))]
  const pull = pullSides(scene, sides)
  const { direction } = sides[0]!
  const isAlone = walls.length === 1 && sides.length === walls[0]!.path.points.length - 1 && !isHeld(scene, walls)
  const moved = {
    corners: sides.flatMap(({ from, to }) => [from, to]), moving: new Set(walls.map(({ id }) => id)),
    only: isAlone ? undefined : squareTo(direction, [0, 0]),
  }
  return (hand) => {
    const { by, marks } = shiftOf(scene, moved, press, hand)
    const changed = pull(by)
    // Beyond a few walls, the lengths of those that follow would hide the plan.
    const measured = changed.length <= MOST_SIDES ? changed : changed.filter(({ id }) => moved.moving.has(id))
    const [own] = walls.length === 1 ? changed.filter(({ id }) => moved.moving.has(id)) : []
    const beside = own ? asideFigures(scene, own) : { marks: [], entries: [] }
    return {
      ...nothing, label: `Déplacer ${namesOf(scene.project, walls.map(({ id }) => id))}`, ...wallChange(scene, changed, true),
      marks: [...measured.flatMap((wall) => sidesSeen(scene, wall, changed).map(({ from, to }) => measure(from, to))), ...beside.marks, ...marks],
      entries: [{ field: 'shift', label: 'Déplacement', unit: 'm', value: Math.hypot(...by) }, ...beside.entries],
    }
  }
}

/** A side whose middle follows the hand, between its two ends that stay. */
function bendMovement(scene: Scene, element: Bendable, index: number, press: Touch): (hand: Touch) => Change {
  const [bend, middle] = [bending(scene, element, index), middleOfSide(element, index)]
  return (hand) => {
    const { elements, problem, hint, entries } = bend(carried(hand, press, middle))
    const walls = elements.filter((one) => one.type === 'wall')
    return { ...nothing, label: `Courber ${theElement(element)}`, elements, problem, notice: misfit(scene, walls, elements) ?? hint, entries }
  }
}

function outlineSideMovement(scene: Scene, element: Shaped, { ring, index }: { ring: number; index: number }, press: Touch): (hand: Touch) => Change {
  const path = ringsOf(element)[ring]!
  const [from, to] = [path.points[index]!, path.points[(index + 1) % path.points.length]!]
  const moved = { corners: [from, to], moving: new Set([element.id]), only: squareTo(towards(from, to), [0, 0]), hasFaces: true }
  return (hand) => {
    const { by, marks } = shiftOf(scene, moved, press, hand)
    const next = withSide(path, index, by)
    return { ...nothing, label: `Modifier ${theElement(element)}`, elements: [withRing(element, ring, next)], marks: [...besides(next, [index, index + 1], true), ...marks] }
  }
}

function pointMovement(scene: Scene, element: Shaped, { ring, index }: { ring: number; index: number }, press: Touch): (hand: Touch) => Change {
  const path = ringsOf(element)[ring]!
  const { points } = path
  const closed = isClosed(element)
  const beside = [points[index - 1] ?? (closed ? points.at(-1) : undefined), points[index + 1] ?? (closed ? points[0] : undefined)].filter((at) => at !== undefined)
  const at = points[index]!
  const aim: Aim = {
    left: at, moving: new Set([element.id]), hasFaces: true, tracks: beside.map((one) => ({ at: one, direction: towards(one, at) })),
    beside: element.type === 'stair' ? halfWidth(scene.project, element) : undefined,
  }
  return (hand) => {
    const held = snap(scene, carried(hand, press, at), aim)
    const next = withPoint(path, index, held.at)
    return { ...nothing, label: `Modifier ${theElement(element)}`, elements: [withRing(element, ring, next)], marks: [...besides(next, [index], closed), ...snapMarks(held)] }
  }
}

/** The lengths of the sides that end at some points of a path. */
function besides({ points }: Path, indexes: readonly number[], closed: boolean): Overlay[] {
  const count = points.length
  const sides = new Set(indexes.flatMap((index) => [index - 1, index]).map((i) => (closed ? (i + count) % count : i)).filter((i) => i >= 0 && (closed || i < count - 1)))
  return [...sides].map((i) => measure(points[i]!, points[(i + 1) % count]!))
}

function sectionEndMovement(scene: Scene, line: SectionLine, index: number, press: Touch): (hand: Touch) => Change {
  const [at, other] = index === 0 ? [line.from, line.to] : [line.to, line.from]
  const aim: Aim = { from: other, left: at, moving: new Set([line.id]) }
  return (hand) => {
    const held = snap(scene, carried(hand, press, at), aim)
    const next = { ...line, [index === 0 ? 'from' : 'to']: held.at }
    return { ...nothing, label: 'Modifier la coupe', elements: [], sections: [next], marks: [...sectionMarks(next), ...snapMarks(held)] }
  }
}

function turnMovement(scene: Scene, item: Extract<Element, { type: 'item' }>): (hand: Touch) => Change {
  const axis = angleOf(scene.axes[0])
  return (hand) => {
    const rotation = turnTowards(item, hand, axis)
    const next = { ...item, rotation }
    return { ...nothing, label: `Tourner ${theElement(item)}`, elements: [next], entries: [{ field: 'angle', label: 'Rotation', unit: 'deg', value: rotation }] }
  }
}

function wholeMovement(scene: Scene, selected: readonly Id[], press: Touch): (hand: Touch) => Change {
  const { project } = scene
  const elements = selected.flatMap((id) => find(project.elements, id) ?? [])
  const sections = selected.flatMap((id) => find(project.sections, id) ?? [])
  const [only] = elements.length === 1 && sections.length === 0 ? elements : []
  if (only?.type === 'opening') return openingMovement(scene, only, press)
  if (only?.type === 'item') return itemMovement(scene, only, press)
  const walls = elements.filter((element) => element.type === 'wall')
  if (only?.type === 'wall') return sideMovement(scene, [sideNear(only, press.at)], press)
  const label = `Déplacer ${namesOf(project, selected)}`
  const move = shifter(scene, elements, sections)
  const first = walls[0] && sidesOfWall(walls[0])[0]!.direction
  const areRow = first !== undefined && walls.length === elements.length && sections.length === 0
    && walls.every((wall) => sidesOfWall(wall).every(({ direction }) => Math.abs(direction[0] * first[1] - direction[1] * first[0]) < 0.02)) && isHeld(scene, walls)
  const moved = {
    corners: [...elements.flatMap((element) => cornersToHold(scene, element)), ...sections.flatMap(({ from, to }) => [from, to])],
    moving: new Set(selected), only: areRow ? squareTo(first, [0, 0]) : undefined, hasFaces: true,
  }
  return (hand) => {
    const { by, marks } = shiftOf(scene, moved, press, hand)
    const change = move(by)
    return { ...nothing, label, ...change, marks: [...change.sections.flatMap((line) => sectionMarks(line)), ...marks] }
  }
}

function cornersToHold(scene: Scene, element: Element): readonly Point[] {
  if (element.type === 'wall') return element.path.points
  if (element.type === 'item' || element.type === 'room') return [element.at]
  if (element.type === 'stair') return [...element.path.points, ...scene.placed.find(({ id }) => id === element.id)?.body?.outer ?? []]
  return isShaped(element) ? ringsOf(element)[0]!.points : []
}

/** Several elements moved together. The walls that meet theirs follow, and an opening alone slides along its wall. */
export function shifter(scene: Scene, elements: readonly Element[], sections: readonly SectionLine[]): (by: Point) => Pick<Change, 'elements' | 'sections' | 'problem' | 'notice'> {
  const walls = elements.filter((element) => element.type === 'wall')
  const own = new Set(walls.map(({ id }) => id))
  const pull = walls.length > 0 ? pullSides(scene, walls.flatMap(sidesOfWall)) : () => []
  return (by) => {
    const change = wallChange(scene, pull(by), true)
    const problems: Array<string | null> = [change.problem]
    const others = elements.flatMap((element): Element[] => {
      if (element.type === 'wall') return []
      if (element.type !== 'opening') return [shifted(element, by)]
      const [place, from] = [scene.walls.get(element.wall), resolve(scene.project, element.position)]
      if (own.has(element.wall) || !place || from === undefined) return []
      const next = { ...element, position: given(from + dot(by, pointOn(place, from).direction)) }
      problems.push(openingProblem(scene, place, next))
      return [next]
    })
    return {
      elements: [...change.elements, ...others], sections: sections.map((line) => shiftedLine(line, by)),
      problem: problems.find((problem) => problem !== null) ?? null, notice: change.notice,
    }
  }
}

function openingMovement(scene: Scene, opening: Opening, press: Touch): (hand: Touch) => Change {
  const home = scene.walls.get(opening.wall)!
  const known = resolve(scene.project, opening.width)
  const [width, isOpen] = [known ?? 0, known === undefined]
  const middle = (resolve(scene.project, opening.position) ?? 0) + width / 2
  const offset = placeAlong(home, press.at).along - middle
  let last = home
  return (hand) => {
    last = wallUnder(scene, hand) ?? last
    const { along } = placeAlong(last, hand.at)
    const { from, isMiddle } = settled(scene, last, opening, along - (last === home ? offset : 0), hand)
    const next: Opening = { ...opening, wall: last.wall.id, position: given(from), ...(isOpen && { anchor: 'middle' }) }
    const at = pointOn(last, from + width / 2).at
    const { marks, entries } = figuresOf(scene, next)
    return {
      ...nothing, label: `Déplacer ${theElement(opening)}`, elements: [next], problem: openingProblem(scene, last, next),
      marks: isMiddle ? [...marks, { kind: 'snap', at, to: 'middle' }] : marks, entries,
    }
  }
}

function itemMovement(scene: Scene, item: Extract<Element, { type: 'item' }>, press: Touch): (hand: Touch) => Change {
  const leaning = leaningOf(scene, item)
  return (hand) => {
    const { item: next } = standing(scene, item, carried(hand, press, item.at), leaning)
    return { ...nothing, label: `Déplacer ${theElement(item)}`, elements: [next], ...figuresOf(scene, next) }
  }
}
