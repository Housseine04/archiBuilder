import { depthOf } from './solids'
import type { Element, Id, Pillar, Project, Roof, Slab, Storey, Wall } from './types'
import { find, heightOf, known, resolve } from './values'

/** In metres: two storeys whose levels are closer are the parts of a split level. */
const SPLIT = 2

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
