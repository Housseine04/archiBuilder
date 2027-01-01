import { memo } from '../../core/memo'
import { neighbour } from '../../core/storeys'
import type { Dig, Ground, Id, Project, Storey } from '../../core/types'
import { find, heightOf, known } from '../../core/values'
import type { Mark } from '../../draw/types'
import { digSigns, landSigns } from '../../edit/land/signs'
import { sceneOf } from '../../edit/scene'
import { union } from '../../plan/arrangement'
import type { Polygon } from '../../plan/polygon'

/** The signs of the land for a scale: millimetres of paper for one metre. */
export type Signs = (mm: number) => Mark[]

const elevationOf = ({ levels }: Project, { level }: Storey): number | undefined => {
  const found = find(levels, level)
  return found && known(found.elevation)
}

/** The storey that stands nearest to level 0,00: the land is drawn around it. */
export function storeyAtZero(project: Project): Id | null {
  const away = (storey: Storey) => Math.abs(elevationOf(project, storey) ?? Infinity)
  return Object.values(project.storeys).sort((a, b) => away(a) - away(b))[0]?.id ?? null
}

/** In metres: a storey this close to level 0,00 stands on the land as well, such as the other part of a split level. */
const NEAR = 2

/** Where the building stands on the land, which has no signs there. */
export function builtOn(project: Project): Polygon[] {
  const near = Object.values(project.storeys).filter((storey) => Math.abs(elevationOf(project, storey) ?? Infinity) < NEAR)
  // The walls of one part can close those of the other.
  return union(near.flatMap(({ id }) => sceneOf(project, id).shell())).map(({ outer }) => ({ outer, holes: [] }))
}

const kept = memo<Ground, Signs | null>()

/**
 * What the plan of a storey shows of the land: all of it around the storey at level 0,00, and on those below what is dug as deep as they are.
 * The same function as before while nothing of the land changed, whatever else the architect draws.
 */
export function signsOn(project: Project, id: Id): Signs | null {
  const { settings: { ground, groundLevel, around }, elements, levels, storeys, globals, assemblies } = project
  const storey = find(storeys, id)
  if (!ground || !storey) return null
  const isAtZero = storeyAtZero(project) === id
  const outside = Object.values(elements).filter((element) => element.type === 'wall' && element.external)
  return kept(ground, [groundLevel, around, levels, storeys, globals, assemblies, id, ...outside], () => {
    // Its signs do not depend on the building, except for its place.
    const bare = { ...project, elements: {} }
    if (isAtZero) {
      const built = builtOn(project)
      return (mm) => landSigns(bare, mm, built)
    }
    const digs = ground.digs.filter((dig) => reaches(project, dig, storey))
    return digs.length === 0 ? null : (mm) => digSigns(bare, digs, mm)
  })
}

/** Whether something is dug under the ceiling of a storey that stands below level 0,00. */
function reaches(project: Project, dig: Dig, storey: Storey): boolean {
  const over = neighbour(project, storey, 1)
  const [floor, ceiling] = [elevationOf(project, storey), over && elevationOf(project, over)]
  const heights = (dig.kind === 'well' ? [dig.bottom] : [dig.from, dig.to]).flatMap((height) => heightOf(project, height) ?? [])
  return floor !== undefined && floor < 0 && ceiling !== undefined && heights.some((height) => height < ceiling)
}
