import type { Command, Element, Finish, Id, Opening, Point, Project, Wall } from '../core/types'
import { find } from '../core/values'
import { flatten } from '../plan'
import { outdoorSides } from '../shapes/storeys'

/** How far a finish goes: the element itself, those like it on its storey or on its façade, or all of them. */
export type Reach = 'one' | 'storey' | 'side' | 'all'

/** Length of a wall that is seen from each direction, in degrees from +x. */
function facing(project: Project, wall: Wall, directions: readonly number[]): number[] {
  const sides = outdoorSides(project, wall.storey).get(wall.id)
  // Outdoors is on the right of the path, unless only its left side is.
  const turn = sides?.left && !sides.right ? 1 : -1
  const points = flatten(wall.path, false)
  return directions.map((direction) => points.slice(1).reduce((total, [x, y], i) => {
    const [fromX, fromY] = points[i] as Point
    const [nx, ny] = [-(y - fromY) * turn, (x - fromX) * turn]
    const angle = (direction * Math.PI) / 180
    return total + Math.max(0, nx * Math.cos(angle) + ny * Math.sin(angle))
  }, 0))
}

/** The external wall that an element is, or stands in. */
function facadeOf(project: Project, element: Element): Wall | null {
  const wall = element.type === 'opening' ? find(project.elements, element.wall) : element
  return wall?.type === 'wall' && wall.external ? wall : null
}

/** The façade that shows most of a wall, or of the wall of an opening. Null for what is inside, and when the project has no façade. */
export function sideOf(project: Project, element: Element): Id | null {
  const wall = facadeOf(project, element)
  const views = Object.values(project.elevations)
  if (!wall || views.length === 0) return null
  // One looks at a façade against the direction that it faces.
  const seen = facing(project, wall, views.map(({ towards }) => towards + 180))
  return views[seen.indexOf(Math.max(...seen))]!.id
}

const HAS_FRAME: ReadonlyArray<Opening['kind']> = ['window', 'glazed']

/** What takes its colour together: façades, inside walls, frames of windows and glazed walls, doors, and each other type. */
function familyOf(element: Element): string {
  if (element.type === 'wall') return element.external ? 'facade' : 'wall'
  if (element.type === 'opening') return HAS_FRAME.includes(element.kind) ? 'frame' : element.kind
  return element.type
}

/** The elements that take a finish together with these ones. */
export function reached(project: Project, elements: readonly Element[], reach: Reach): Element[] {
  if (reach === 'one') return [...elements]
  const families = new Set(elements.map(familyOf))
  const alike = Object.values(project.elements).filter((element) => families.has(familyOf(element)))
  if (reach === 'all') return alike
  if (reach === 'storey') {
    const storeys = new Set(elements.map(({ storey }) => storey))
    return alike.filter(({ storey }) => storeys.has(storey))
  }
  const sides = new Set(elements.flatMap((element) => sideOf(project, element) ?? []))
  return alike.filter((element) => sides.has(sideOf(project, element) ?? ''))
}

export type Look = Pick<Finish, 'name' | 'pattern' | 'colour'>

export const isSameLook = (a: Pick<Finish, 'pattern' | 'colour'>, b: Pick<Finish, 'pattern' | 'colour'>) => a.pattern === b.pattern && a.colour === b.colour

/** Where a finish of an element stands. */
export type FinishField = readonly ['finish'] | readonly ['finishes', 'floor' | 'walls' | 'ceiling']

/** Gives a finish to elements, and adds it to the project when it is not there yet. Null takes it away. */
export function dress(project: Project, elements: readonly Element[], field: FinishField, wanted: Look | null): Command[] {
  const same = wanted && Object.values(project.finishes).find((finish) => isSameLook(finish, wanted))
  const id = wanted && (same?.id ?? freeId(project, `${wanted.pattern}-${wanted.colour.slice(1)}`))
  return [
    ...(same || !wanted ? [] : [{ do: 'add', to: 'finishes', entry: { id: id!, name: wanted.name, pattern: wanted.pattern, colour: wanted.colour } } satisfies Command]),
    ...elements.flatMap((element): Command[] => {
      const [first, last] = field
      const inside = (element as unknown as Record<string, unknown>)[first!]
      // The finishes of a room stand together in a field that it does not have at first.
      if (last !== undefined && inside === undefined) return id === null ? [] : [{ do: 'set', in: 'elements', id: element.id, field: [first!], to: { [last]: id } }]
      return [{ do: 'set', in: 'elements', id: element.id, field, to: id }]
    }),
  ]
}

export function freeId(project: Project, wanted: Id): Id {
  let id = wanted
  while (Object.hasOwn(project.finishes, id)) id += '-2'
  return id
}
