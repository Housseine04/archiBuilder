import { resolve } from '../../core/values'
import type { Element, Item, Opening, Path, Point, Wall } from '../../core/types'
import { given } from '../change'
import { measure } from '../ghost'
import { FINEST, MOST_SIDES } from '../limits'
import { freeAround, openingProblem } from '../openings'
import { dot, from as going, gap, minus, plus, times, towards, wholeTurn } from '../plane'
import { pointOn, sidesOfWall, type Scene } from '../scene'
import { sidesSeen } from '../seen'
import type { Entry, Overlay, Typed } from '../types'
import { isBendable, radiusEntries, typedRadius } from './bend'
import { clearancesOf, spacesBeside } from './items'
import { isClosed, rectangleOf, ringsOf, withRing, withSide, type Shaped } from './rings'
import { pullSides, stopsAt, stretch, wallProblem, withOpenings } from './walls'

/** What is written beside an element, and what can be typed for it. */
export interface Figures {
  marks: Overlay[]
  entries: Entry[]
}

const NONE: Figures = { marks: [], entries: [] }
const NEGATIVE = 'Il faut une distance positive.'
const STOPPED = "Ce mur s'arrête contre un autre mur. Déplacez cet autre mur pour l'allonger."
const ZERO = 'Il faut une longueur supérieure à zéro.'
/** Between the two ends of what is bent: its own length is longer. */
const CHORD = 'Corde'

/** The figures of an element as it is, or as it will be with others that change with it. */
export function figuresOf(scene: Scene, element: Element, changed: readonly Element[] = [element]): Figures {
  switch (element.type) {
    case 'wall': return wallFigures(scene, element, changed.filter((one) => one.type === 'wall'))
    case 'opening': return openingFigures(scene, element)
    case 'item': return itemFigures(scene, element)
    case 'room': return NONE
    default: {
      const { marks, entries } = shapeFigures(element)
      return isBendable(element) ? { marks, entries: [...entries, ...radiusEntries(element.path)] } : { marks, entries }
    }
  }
}

/** The same element once a figure is typed, with all that changes with it, or the reason why it cannot be. */
export function typedOn(scene: Scene, element: Element, { field, value, stays }: Typed): Element[] | string {
  const index = Number(field.split('-')[1] ?? 0)
  switch (element.type) {
    case 'wall': {
      if (value <= 0) return ZERO
      if (field.startsWith('radius')) return typedRadius(scene, element, index, value)
      const walls = field.startsWith('aside') ? wallAside(scene, element, index, value) : wallOfLength(scene, element, index, value, stays)
      return typeof walls === 'string' ? walls : wallProblem(scene, walls, true) ?? withOpenings(scene, walls)
    }
    case 'opening': return typedOpening(scene, element, field, value)
    case 'item': {
      if (field === 'angle') return [{ ...element, rotation: wholeTurn(value) }]
      if (value < 0) return NEGATIVE
      const { direction, value: now } = clearancesOf(scene, element)[index]!
      return [{ ...element, at: going(element.at, direction, now - value) }]
    }
    case 'room': return []
    default:
      if (value <= 0) return ZERO
      return isBendable(element) && field.startsWith('radius') ? typedRadius(scene, element, index, value) : [typedShape(element, index, value)]
  }
}

function lengths(sides: ReadonlyArray<{ from: Point; to: Point }>, label: string): Figures {
  if (sides.length > MOST_SIDES) return NONE
  const fieldOf = (i: number) => (i === 0 ? 'length' : `length-${i}`)
  return {
    marks: sides.map(({ from, to }, i) => measure(from, to, fieldOf(i))),
    entries: sides.map(({ from, to }, i) => ({ field: fieldOf(i), label: sides.length === 1 ? label : `Côté ${i + 1}`, unit: 'm', value: gap(from, to) })),
  }
}

function wallFigures(scene: Scene, wall: Wall, changed: readonly Wall[]): Figures {
  const sides = sidesSeen(scene, wall, changed)
  const { marks, entries } = lengths(sides, wall.path.bulges?.[0] ? CHORD : 'Longueur du mur')
  const beside = asideFigures(scene, wall)
  return {
    marks: [...marks, ...beside.marks],
    entries: [
      ...entries.map((entry, i): Entry => ({ ...entry, ends: [sideOf(times(sides[i]!.direction, -1)), sideOf(sides[i]!.direction)] })),
      ...radiusEntries(wall.path), ...beside.entries,
    ],
  }
}

/** How far a wall is from those that it faces. */
export function asideFigures(scene: Scene, wall: Wall): Figures {
  const beside = spacesBeside(scene, wall)
  const fieldOf = (i: number) => `aside-${i}`
  return {
    marks: beside.map(({ from, to, value }, i) => measure(from, to, fieldOf(i), value)),
    entries: beside.map(({ direction, value }, i): Entry => ({ field: fieldOf(i), label: `Jusqu'au mur ${sideOf(direction)}`, unit: 'm', value })),
  }
}

/** The end of a wall that does not move while its length is typed. */
export function endThatStays(scene: Scene, element: Element, { field, stays }: Typed): Point | null {
  if (element.type !== 'wall' || !field.startsWith('length')) return null
  const side = sidesSeen(scene, element)[Number(field.split('-')[1] ?? 0)]
  return side ? (stays === 'end' ? side.to : side.from) : null
}

function wallOfLength(scene: Scene, wall: Wall, index: number, value: number, stays: Typed['stays']): Wall[] | string {
  const [side, seen] = [sidesOfWall(wall)[index]!, sidesSeen(scene, wall)[index]!]
  const [length, hidden] = [gap(seen.from, seen.to), { start: dot(minus(seen.from, side.from), side.direction), end: dot(minus(side.to, seen.to), side.direction) }]
  const isStopped = stopsAt(scene, side, stays === 'end' ? 'start' : 'end')
  if (isStopped && value > length + FINEST) return STOPPED
  // The end that leaves the wall against which it stood takes nothing of it along.
  return stretch(scene, side, value + (isStopped ? hidden[stays ?? 'start'] : hidden.start + hidden.end), stays)
}

/** The same wall, further from the one that it faces or closer to it. Under the hand, it may already be aside from its place. */
function wallAside(scene: Scene, wall: Wall, index: number, value: number): Wall[] {
  const { direction, value: now } = spacesBeside(scene, wall)[index]!
  const [side, home] = [sidesOfWall(wall)[0]!, sidesOfWall(scene.walls.get(wall.id)!.wall)[0]!]
  return pullSides(scene, [home])(times(direction, dot(minus(side.from, home.from), direction) + now - value))
}

function shapeFigures(element: Shaped): Figures {
  const [{ points, bulges }] = ringsOf(element) as [Path]
  const sides = points.slice(1).map((to, i) => ({ from: points[i]!, to }))
  if (!isClosed(element)) return lengths(sides, bulges?.[0] ? CHORD : 'Longueur')
  return 'outline' in element && rectangleOf(element.outline) ? lengths(sides.slice(0, 2), '') : NONE
}

/** The start stays. What comes after the side that changes goes with its end, parallel to itself. */
function typedShape(element: Shaped, index: number, value: number): Shaped {
  const [path] = ringsOf(element) as [ReturnType<typeof ringsOf>[number]]
  const [from, to] = [path.points[index]!, path.points[index + 1]!]
  const by = times(towards(from, to), value - gap(from, to))
  if (isClosed(element)) return withRing(element, 0, withSide(path, index + 1, by))
  return withRing(element, 0, { ...path, points: path.points.map((at, i) => (i > index ? plus(at, by) : at)) })
}

function openingFigures(scene: Scene, opening: Opening): Figures {
  const place = scene.walls.get(opening.wall)
  const [from, width] = [resolve(scene.project, opening.position), resolve(scene.project, opening.width) ?? 0]
  if (!place || from === undefined) return NONE
  const free = freeAround(scene, place, from, from + width, opening.id)
  const at = (along: number) => pointOn(place, along).at
  const figures = [
    { field: 'before', label: free.before ? "Jusqu'à l'ouverture précédente" : "Jusqu'au départ du mur", from: free.from, to: from },
    { field: 'after', label: free.after ? "Jusqu'à l'ouverture suivante" : "Jusqu'à la fin du mur", from: from + width, to: free.to },
  ]
  return {
    marks: figures.map((one) => measure(at(one.from), at(one.to), one.field, one.to - one.from)),
    entries: [
      ...figures.map(({ field, label, from, to }): Entry => ({ field, label, unit: 'm', value: to - from })),
      ...(free.before ? [{ field: 'start', label: 'Depuis le départ du mur', unit: 'm', value: from } satisfies Entry] : []),
    ],
  }
}

function typedOpening(scene: Scene, opening: Opening, field: string, value: number): Element[] | string {
  const place = scene.walls.get(opening.wall)!
  const [from, width] = [resolve(scene.project, opening.position) ?? 0, resolve(scene.project, opening.width) ?? 0]
  if (value < 0) return NEGATIVE
  const free = freeAround(scene, place, from, from + width, opening.id)
  const { anchor: _, ...placed } = opening
  const next: Opening = {
    ...placed, position: given(field === 'before' ? free.from + value : field === 'after' ? free.to - width - value : value),
    // As long as the width is a question, the jamb that the figure leads to is the one that stays.
    ...(field === 'after' && resolve(scene.project, opening.width) === undefined && { anchor: 'end' }),
  }
  return openingProblem(scene, place, next) ?? [next]
}

function itemFigures(scene: Scene, item: Item): Figures {
  const clearances = clearancesOf(scene, item)
  const fieldOf = (i: number) => `wall-${i}`
  return {
    marks: clearances.flatMap(({ from, to, value }, i) => (value > 0 ? [measure(from, to, fieldOf(i), value)] : [])),
    entries: [
      ...clearances.map(({ direction, value }, i): Entry => ({ field: fieldOf(i), label: `Jusqu'au mur ${sideOf(direction)}`, unit: 'm', value })),
      { field: 'angle', label: 'Rotation', unit: 'deg', value: item.rotation },
    ],
  }
}

/** On the sheet. */
export function sideOf([x, y]: Point): string {
  if (Math.abs(x) >= Math.abs(y)) return x > 0 ? 'à droite' : 'à gauche'
  return y > 0 ? 'en haut' : 'en bas'
}
