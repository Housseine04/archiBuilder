import type { Assembly, Command, Id, Layer, Project, Wall } from '../../core/types'
import { usersOf } from '../../core/links'
import { find, resolve } from '../../core/values'
import { outdoorSides } from '../../shapes/storeys'
import { newId } from './value-commands'

/** A new composition has one layer, whose thickness is a question. */
export const addAssembly = (id: Id, name: string): Command =>
  ({ do: 'add', to: 'assemblies', entry: { id, name, layers: [blankLayer(name)] } })

export const blankLayer = (name: string): Layer => ({ name, role: 'structure', thickness: { status: 'unknown' } })

export const copyAssembly = (id: Id, { name, layers }: Assembly): Command => ({ do: 'add', to: 'assemblies', entry: { id, name: `${name}, copie`, layers } })

export const setLayers = (id: Id, layers: readonly Layer[]): Command[] => [{ do: 'set', in: 'assemblies', id, field: ['layers'], to: layers }]

/** The same list with one of its items at another place. */
export function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const rest = items.toSpliced(from, 1)
  return rest.toSpliced(to, 0, items[from]!)
}

/** Where a row that is dragged would go: past each neighbour whose middle it has crossed. Distances in pixels, down the list. */
export function dropIndex(heights: readonly number[], from: number, by: number): number {
  let [to, left] = [from, Math.abs(by)]
  const step = by > 0 ? 1 : -1
  for (let next = from + step; next >= 0 && next < heights.length && left > heights[next]! / 2; next += step) {
    left -= heights[next]!
    to = next
  }
  return to
}

/** Null as soon as one layer is not known. */
export function totalOf(project: Project, { layers }: Pick<Assembly, 'layers'>): number | null {
  return layers.reduce<number | null>((sum, { thickness }) => {
    const value = resolve(project, thickness)
    return sum === null || value === undefined ? null : sum + value
  }, 0)
}

/** What a composition is used for. Null while nothing uses it. */
export function useOf(project: Project, id: Id): 'wall' | 'plate' | null {
  const [user] = usersOf(project, 'assemblies', id)
  return user ? (find(project.elements, user.id)?.type === 'wall' ? 'wall' : 'plate') : null
}

/** Which end of its layers a wall turns outdoors. Null inside, for a wall with both faces outdoors, or that cannot be shaped yet. */
export function outerEnd(project: Project, wall: Wall): 'first' | 'last' | null {
  const sides = wall.external ? outdoorSides(project, wall.storey).get(wall.id) : undefined
  return !sides || sides.left === sides.right ? null : sides.left ? 'first' : 'last'
}

/** The external walls that use a composition, by the end of its layers that they turn outdoors. */
export function facing(project: Project, id: Id): { first: Wall[]; last: Wall[] } {
  const found = { first: [] as Wall[], last: [] as Wall[] }
  for (const element of Object.values(project.elements)) {
    if (element.type !== 'wall' || element.assembly !== id) continue
    const end = outerEnd(project, element)
    if (end) found[end].push(element)
  }
  return found
}

/** An element that shares its composition takes a copy of it, which it can change alone. */
export function ownAssembly(shared: Assembly, element: { id: Id }, name: string): Command[] {
  const id = newId()
  return [
    { do: 'add', to: 'assemblies', entry: { id, name: `${shared.name}, ${name}`, layers: shared.layers } },
    { do: 'set', in: 'elements', id: element.id, field: ['assembly'], to: id },
  ]
}
