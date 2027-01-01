import { contentsOf, inspectSettings } from '../core/shape'
import type { Element, Height, Id, Param, Project, Storey, Value } from '../core/types'
import { find, heightOf, resolve } from '../core/values'

/** The height of something above a level. Known even when the level itself is not, if both are measured from it. */
export function heightAbove(project: Project, height: Height, level: Id): number | undefined {
  if (height.level === level) return height.offset === undefined ? 0 : resolve(project, height.offset)
  const [high, low] = [heightOf(project, height), heightOf(project, { level })]
  return high === undefined || low === undefined ? undefined : high - low
}

/** Whether a value that shapes an element, or its shape itself, is only proposed, and still waits for the architect. */
export const isProposed = (project: Project, element: Element): boolean => placesWith(project, element, 'proposed').length > 0

/** The settings that describe the land. Only sections and façades show it. */
export const LAND = ['groundLevel', 'ground']

/** The proposed values of some elements, and of the levels. One that several elements use counts once. */
export function countProposed(project: Project, elements: readonly Element[], levels: Iterable<Id>): number {
  const places = new Set(elements.flatMap((element) => placesWith(project, element, 'proposed')))
  for (const id of levels) if (find(project.levels, id)?.elevation.status === 'proposed') places.add(`levels:${id}`)
  return places.size
}

/** The proposed heights of the land around the building. */
export const countProposedLand = ({ settings }: Project): number =>
  inspectSettings(settings).values.filter(({ at, param }) => LAND.includes(String(at[0])) && 'status' in param && param.status === 'proposed').length

/** Whether an element cannot be drawn because a value is missing: its own, that of the wall of an opening, or the level of its floor. */
export function isMissing(project: Project, element: Element): boolean {
  if (placesWith(project, element, 'unknown').length > 0) return true
  if (element.type === 'item') return heightOf(project, { level: find(project.storeys, element.storey)?.level ?? '' }) === undefined
  const wall = element.type === 'opening' ? find(project.elements, element.wall) : undefined
  return wall !== undefined && placesWith(project, wall, 'unknown').length > 0
}

/** Where the values with a status are: in the element, or in what it follows. */
function placesWith(project: Project, element: Element, status: Value['status']): string[] {
  const { refs, values } = contentsOf('elements', element)
  const placeOf = (param: Param, own: string): string[] => {
    const value = 'global' in param ? find(project.globals, param.global)?.value : param
    return value?.status !== status ? [] : ['global' in param ? `globals:${param.global}` : own]
  }
  return [
    ...(element.seen?.status === status ? [`elements:${element.id}`] : []),
    ...values.flatMap(({ at, param }) => placeOf(param, `elements:${element.id}:${at.join('.')}`)),
    ...refs.flatMap(({ in: collection, id }) => (collection === 'levels'
      ? (find(project.levels, id)?.elevation.status === status ? [`levels:${id}`] : [])
      : collection === 'assemblies' ? (find(project.assemblies, id)?.layers ?? []).flatMap(({ thickness }, i) => placeOf(thickness, `assemblies:${id}:${i}`)) : [])),
  ]
}

/** The storey just above or below another one, by their order. */
export function neighbour(project: Project, storey: Storey, direction: 1 | -1): Storey | undefined {
  return Object.values(project.storeys)
    .filter(({ order }) => (order - storey.order) * direction > 0)
    .sort((a, b) => (a.order - b.order) * direction)[0]
}
