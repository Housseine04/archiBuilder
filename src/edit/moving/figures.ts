import { resolve } from '../../core/values'
import type { Element, Item, Opening, Point } from '../../core/types'
import { given } from '../change'
import { measure } from '../ghost'
import { MOST_SIDES } from '../limits'
import { freeAround, openingProblem } from '../openings'
import { from as going, gap, plus, times, towards, wholeTurn } from '../plane'
import { pointOn, sidesOfWall, type Scene } from '../scene'
import type { Entry, Overlay } from '../types'
import { clearancesOf } from './items'
import { isClosed, rectangleOf, ringsOf, withRing, withSide, type Shaped } from './rings'
import { stretch, wallProblem, withOpenings } from './walls'

/** What is written beside an element, and what can be typed for it. */
export interface Figures {
  marks: Overlay[]
  entries: Entry[]
}

const NONE: Figures = { marks: [], entries: [] }
const NEGATIVE = 'Il faut une distance positive.'
const ZERO = 'Il faut une longueur supérieure à zéro.'

/** The figures of an element as it is, or as it will be. */
export function figuresOf(scene: Scene, element: Element): Figures {
  switch (element.type) {
    case 'wall': return lengths(sidesOfWall(element), 'Longueur du mur')
    case 'opening': return openingFigures(scene, element)
    case 'item': return itemFigures(scene, element)
    case 'room': return NONE
    default: return shapeFigures(element)
  }
}

/** The same element once a figure is typed, with all that changes with it, or the reason why it cannot be. */
export function typedOn(scene: Scene, element: Element, field: string, value: number): Element[] | string {
  const index = Number(field.split('-')[1] ?? 0)
  switch (element.type) {
    case 'wall': {
      if (value <= 0) return ZERO
      const walls = stretch(scene, sidesOfWall(element)[index]!, value)
      return wallProblem(scene, walls, true) ?? withOpenings(scene, walls)
    }
    case 'opening': return typedOpening(scene, element, field, value)
    case 'item': {
      if (field === 'angle') return [{ ...element, rotation: wholeTurn(value) }]
      if (value < 0) return NEGATIVE
      const { direction, value: now } = clearancesOf(scene, element)[index]!
      return [{ ...element, at: going(element.at, direction, now - value) }]
    }
    case 'room': return []
    default: return value <= 0 ? ZERO : [typedShape(element, index, value)]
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

function shapeFigures(element: Shaped): Figures {
  const [{ points }] = ringsOf(element) as [{ points: Point[] }]
  const sides = points.slice(1).map((to, i) => ({ from: points[i]!, to }))
  if (!isClosed(element)) return lengths(sides, 'Longueur')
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
  const next: Opening = { ...opening, position: given(field === 'before' ? free.from + value : field === 'after' ? free.to - width - value : value) }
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
function sideOf([x, y]: Point): string {
  if (Math.abs(x) >= Math.abs(y)) return x > 0 ? 'à droite' : 'à gauche'
  return y > 0 ? 'en haut' : 'en bas'
}
