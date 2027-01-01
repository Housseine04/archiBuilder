import type { Element, Height, Project, Roof } from './types'
import { clean, heightOf } from './values'

/**
 * The highest point of the building, the same on every section and façade. Null while a part that could rise above the
 * others has an unknown height. Windows, railings and furniture do not count, nor does a part whose top is not above its base.
 * The core does not know how high the ridge of a sloped roof is: `ridgeOf` tells it.
 */
export function highestPoint(project: Project, ridgeOf: (roof: Roof) => number | null = () => null): number | null {
  let highest = -Infinity
  for (const element of Object.values(project.elements)) {
    const ends = endsOf(element)
    if (!ends) continue
    if (element.type === 'roof' && Object.keys(element.slopes).length > 0) {
      const ridge = ridgeOf(element)
      if (ridge === null) return null
      highest = Math.max(highest, ridge)
      continue
    }
    const [base, top] = [ends.base && heightOf(project, ends.base), heightOf(project, ends.top)]
    // Inside walls and stairs stop under a floor, so an unknown one leaves the height of the building known.
    if (top === undefined && (element.type === 'stair' || (element.type === 'wall' && !element.external))) continue
    if (top === undefined) return null
    if (base === undefined || top > base) highest = Math.max(highest, top)
  }
  return highest === -Infinity ? null : clean(highest)
}

function endsOf(element: Element): { base?: Height; top: Height } | null {
  switch (element.type) {
    case 'wall': case 'pillar': case 'lift': case 'slab': case 'roof': return element
    case 'stair': return { base: element.from, top: element.to }
    default: return null
  }
}
