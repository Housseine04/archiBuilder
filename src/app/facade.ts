import type { Command, Finish, Id, Point, Project, Wall } from '../core/types'
import { flatten } from '../plan'
import { outdoorSides } from '../shapes/storeys'

export type Reach = 'wall' | 'storey' | 'side' | 'all'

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

/** The façade that shows most of a wall. Null when the project has no façade. */
export function sideOf(project: Project, wall: Wall): Id | null {
  const views = Object.values(project.elevations)
  // One looks at a façade against the direction that it faces.
  const seen = facing(project, wall, views.map(({ towards }) => towards + 180))
  const best = seen.indexOf(Math.max(...seen))
  return views[best]?.id ?? null
}

/** The external walls that take a finish together with this one. */
export function wallsFor(project: Project, wall: Wall, reach: Reach): Wall[] {
  if (reach === 'wall') return [wall]
  const outside = Object.values(project.elements).filter((element) => element.type === 'wall' && element.external) as Wall[]
  if (reach === 'storey') return outside.filter(({ storey }) => storey === wall.storey)
  if (reach === 'all') return outside
  const side = sideOf(project, wall)
  return outside.filter((one) => sideOf(project, one) === side)
}

/** Gives a finish to walls, and adds it to the project when it is not there yet. */
export function dress(project: Project, walls: readonly Wall[], wanted: Omit<Finish, 'id'>): Command[] {
  const same = Object.values(project.finishes).find(({ pattern, colour }) => pattern === wanted.pattern && colour === wanted.colour)
  let id = same?.id ?? `${wanted.pattern}-${wanted.colour.slice(1)}`
  while (!same && Object.hasOwn(project.finishes, id)) id += '-2'
  return [
    ...(same ? [] : [{ do: 'add', to: 'finishes', entry: { id, ...wanted } } satisfies Command]),
    ...walls.map((wall): Command => ({ do: 'set', in: 'elements', id: wall.id, field: ['finish'], to: id })),
  ]
}
