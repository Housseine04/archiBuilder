import { depthOf } from './solids'
import type { Element, Id, Level, Pillar, Point, Project, Roof, Slab, Storey, Wall } from './types'
import { find, heightOf, known, resolve } from './values'

/** From the lowest to the highest. */
export const storeysOf = (project: Project): Storey[] => Object.values(project.storeys).sort((a, b) => a.order - b.order)

/** The storey just above or below another one, by their order. */
export const neighbour = (project: Project, { order }: Storey, direction: 1 | -1): Storey | undefined =>
  direction === 1 ? storeysOf(project).find((one) => one.order > order) : storeysOf(project).findLast((one) => one.order < order)

/** Where a storey ends: at the floor of the next one, or at the first level above it that no storey stands on. */
export function levelAbove(project: Project, storey: Storey): Level | null {
  const next = neighbour(project, storey, 1)
  if (next) return find(project.levels, next.level) ?? null
  const taken = new Set(Object.values(project.storeys).map(({ level }) => level))
  const free = Object.values(project.levels).filter(({ id }) => !taken.has(id))
  const floor = known(find(project.levels, storey.level)?.elevation)
  const higher = free.flatMap((level) => {
    const at = known(level.elevation)
    return at !== undefined && floor !== undefined && at > floor ? [{ level, at }] : []
  }).sort((a, b) => a.at - b.at)
  return higher[0]?.level ?? (free.length === 1 && known(free[0]!.elevation) === undefined ? free[0]! : null)
}

/** In metres: two storeys whose levels are closer are the parts of a split level. */
export const SPLIT = 2

/** What counts on a storey without standing on it. */
export interface Passing {
  /** The walls and the pillars of other storeys that its plan cuts, such as those of a double height. */
  through: Array<Wall | Pillar>
  /** The floors of the other parts of a split level: a room that ends at the edge of its own floor is open to them. */
  beside: Slab[]
  /** The sloped roofs that come down under the cut of its plan, or under the height from which its areas count. */
  slopes: Roof[]
}

export function passingBy(project: Project, elements: readonly Element[]): (storey: Storey) => Passing {
  const { planCut, headroom } = project.settings
  const upright = elements.filter((element) => element.type === 'wall' || element.type === 'pillar')
    .map((element) => ({ element, low: heightOf(project, element.base), high: heightOf(project, element.top) }))
  const roofs = elements.filter((element) => element.type === 'roof' && Object.keys(element.slopes).length > 0)
    .map((roof) => ({ roof: roof as Roof, low: lowestOf(project, roof as Roof) }))
  const reach = Math.max(planCut ?? Number.NaN, known(headroom) ?? Number.NaN)
  const levelOf = (id: Id) => heightOf(project, { level: find(project.storeys, id)?.level ?? '' }) ?? Number.NaN
  const slabs = elements.filter((element) => element.type === 'slab').map((slab) => ({ slab, level: levelOf(slab.storey) }))
  return (storey) => {
    const floor = levelOf(storey.id)
    const cut = floor + (planCut ?? Number.NaN)
    return {
      through: upright.filter(({ element, low, high }) => element.storey !== storey.id && low !== undefined && high !== undefined && low <= cut && cut < high)
        .map(({ element }) => element),
      beside: slabs.filter(({ slab, level }) => slab.storey !== storey.id && Math.abs(level - floor) < SPLIT).map(({ slab }) => slab),
      // A height that is not known could be low enough.
      slopes: roofs.filter(({ low }) => !(low >= floor + reach)).map(({ roof }) => roof),
    }
  }
}

/** The height under which no sloped roof ends a wall. A place that is not known could be the lowest. */
export function belowSlopes(project: Project, elements: readonly Element[]): (wall: Wall) => number {
  const roofs = elements.filter((element) => element.type === 'roof' && Object.keys(element.slopes).length > 0).map((element) => {
    const roof = element as Roof
    const out = Math.max(0, ...Object.values(roof.sides ?? {}).map(({ overhang }) => (overhang ? resolve(project, overhang) ?? Infinity : 0)))
    const low = lowestOf(project, roof)
    return { points: roof.outline.points, out, low: Number.isNaN(low) ? -Infinity : low }
  })
  const isBeside = (axis: 0 | 1, a: readonly Point[], b: readonly Point[], out: number) =>
    Math.max(...a.map((at) => at[axis])) < Math.min(...b.map((at) => at[axis])) - out
  return ({ path: { points } }) => Math.min(Infinity, ...roofs
    .filter((roof) => ([0, 1] as const).every((axis) => !isBeside(axis, points, roof.points, roof.out) && !isBeside(axis, roof.points, points, roof.out)))
    .map(({ low }) => low))
}

/** The lowest place under a sloped roof. Not a number while a value that decides it is unknown. */
function lowestOf(project: Project, roof: Roof): number {
  const [top, depth] = [heightOf(project, roof.top), depthOf(project, roof)].map((value) => value ?? Number.NaN) as [number, number]
  const drops = Object.entries(roof.slopes).map(([side, slope]) => {
    const overhang = roof.sides?.[Number(side)]?.overhang
    const angle = ((resolve(project, slope) ?? Number.NaN) * Math.PI) / 180
    return depth / Math.cos(angle) + (overhang ? (resolve(project, overhang) ?? Number.NaN) : 0) * Math.tan(angle)
  })
  return top - Math.max(...drops)
}
