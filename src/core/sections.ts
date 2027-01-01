import { rise, segmentsOf } from './geometry'
import { thicknessOf } from './joins'
import type { Element, Point, Project, Roof, SectionLine } from './types'
import { resolve } from './values'

/** Where an element is in plan, and how far it can go beyond its points. */
export interface Extent {
  points: readonly Point[]
  reach: number
}

export function extentOf(project: Project, element: Element): Extent {
  switch (element.type) {
    case 'wall': return { points: element.path.points, reach: riseOf(element.path, false) + thicknessOf(project, element) }
    case 'stair': return { points: element.path.points, reach: riseOf(element.path, false) + (resolve(project, element.width) ?? Infinity) }
    case 'railing': case 'limit': return { points: element.path.points, reach: riseOf(element.path, false) }
    case 'roof': return { points: element.outline.points, reach: riseOf(element.outline, true) + overhangOf(project, element) }
    case 'slab': case 'pillar': case 'lift': case 'footing': return { points: element.outline.points, reach: riseOf(element.outline, true) }
    case 'opening': return { points: [], reach: 0 }
    // The size of a library item is not known here.
    case 'room': case 'item': return { points: [element.at], reach: Infinity }
  }
}

/** How far an overhang goes at a sharp corner of the outline, compared with its width. */
const CORNER = 4

const overhangOf = (project: Project, { sides }: Roof) =>
  CORNER * Math.max(0, ...Object.values(sides ?? {}).map(({ overhang }) => (overhang && resolve(project, overhang)) ?? 0))

const riseOf = (path: Parameters<typeof segmentsOf>[0], closed: boolean) => (path.bulges ? Math.max(...segmentsOf(path, closed).map(rise)) : 0)

/** Whether a section can show something: it looks to the left of its line. What stands in front hides nothing here. */
export function isInSection({ points, reach }: Extent, { from, to }: SectionLine): boolean {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  return points.some(([x, y]) => ((to[0] - from[0]) * (y - from[1]) - (to[1] - from[1]) * (x - from[0])) / length >= -reach)
}
