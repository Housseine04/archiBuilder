import { rise, segmentsOf } from './geometry'
import type { Segment } from './geometry'
import type { Element, ElevationView, Id, Point, Project, SectionLine } from './types'
import { layersOf, resolve } from './values'

/**
 * Which elements a section or a façade can show. Nothing is hidden by what stands in front:
 * an element left out by mistake would leave an old drawing on screen, one too many only costs a redraw.
 */
export function sightOf(project: Project) {
  const shells = new Map<Id, Segment[]>()
  for (const element of Object.values(project.elements)) {
    if (element.type !== 'wall' || !element.external) continue
    const shell = shells.get(element.storey) ?? []
    shell.push(...segmentsOf(element.path, false))
    shells.set(element.storey, shell)
  }
  const outsides = new Map<Id, ReturnType<typeof outsidesOf>>()
  for (const element of Object.values(project.elements)) {
    outsides.set(element.id, outsidesOf(element, shells.get(element.storey) ?? []))
  }

  return {
    /** The section looks to the left of its line. */
    inSection(element: Element, { from, to }: SectionLine): boolean {
      // The size of a library item is not known here.
      if (element.type === 'item') return true
      const length = Math.hypot(to[0] - from[0], to[1] - from[1])
      const reach = reachOf(project, element)
      return pointsOf(element).some(([x, y]) =>
        ((to[0] - from[0]) * (y - from[1]) - (to[1] - from[1]) * (x - from[0])) / length >= -reach)
    },

    inElevation(element: Element, { towards }: ElevationView): boolean {
      const outside = outsides.get(element.id)
      if (outside === undefined || outside === 'everywhere') return outside !== undefined
      const angle = (towards * Math.PI) / 180
      return outside.some(([x, y]) => x * Math.cos(angle) + y * Math.sin(angle) < -1e-6)
    },
  }
}

function pointsOf(element: Element): readonly Point[] {
  switch (element.type) {
    case 'wall': case 'stair': case 'railing': return element.path.points
    case 'slab': case 'roof': case 'pillar': case 'lift': case 'footing': return element.outline.points
    case 'room': case 'item': return [element.at]
    case 'opening': return []
  }
}

/** How far an element can extend beyond its points. */
function reachOf(project: Project, element: Element): number {
  const path = 'path' in element ? element.path : 'outline' in element ? element.outline : undefined
  const curve = path?.bulges ? Math.max(...segmentsOf(path, 'outline' in element).map(rise)) : 0
  if (element.type === 'wall') {
    return curve + layersOf(project, project.assemblies[element.assembly]).reduce((sum, layer) => sum + (layer.thickness ?? 0), 0)
  }
  return element.type === 'stair' ? curve + (resolve(project, element.width) ?? 0) : curve
}

/** The directions from which an element can be seen by someone outside the building. */
function outsidesOf(element: Element, shell: Segment[]): Point[] | 'everywhere' {
  if (element.type === 'wall' && !element.external) return []
  if (element.type === 'slab' || element.type === 'roof' || element.type === 'lift') return 'everywhere'
  if (shell.some((segment) => segment.bulge !== 0)) return 'everywhere'
  if (element.type !== 'wall') {
    // Any direction will do. This one is rarely parallel to a wall.
    const [x, y] = [Math.cos(0.3), Math.sin(0.3)]
    const isInside = (point: Point) => crossings(point, [x, y], shell) % 2 === 1 && crossings(point, [-x, -y], shell) % 2 === 1
    return pointsOf(element).every(isInside) ? [] : 'everywhere'
  }
  return segmentsOf(element.path, false).flatMap(({ from, to }): Point[] => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    const left: Point = [(from[1] - to[1]) / length, (to[0] - from[0]) / length]
    const right: Point = [-left[0], -left[1]]
    // Not the middle, where a corner of a symmetrical plan would often be met.
    const middle: Point = [from[0] + 0.4871 * (to[0] - from[0]), from[1] + 0.4871 * (to[1] - from[1])]
    const isLeftOutside = crossings(middle, left, shell) % 2 === 0
    const isRightOutside = crossings(middle, right, shell) % 2 === 0
    if (isLeftOutside === isRightOutside) return [left, right]
    return [isLeftOutside ? left : right]
  })
}

/** How many segments a ray meets. */
function crossings(start: Point, towards: Point, shell: Segment[]): number {
  let count = 0
  for (const { from, to } of shell) {
    const [ax, ay, bx, by] = [from[0] - start[0], from[1] - start[1], to[0] - start[0], to[1] - start[1]]
    const a = towards[0] * ay - towards[1] * ax
    const b = towards[0] * by - towards[1] * bx
    if (a > 0 === b > 0) continue
    const [along, further] = [towards[0] * ax + towards[1] * ay, towards[0] * bx + towards[1] * by]
    if (along + ((further - along) * a) / (a - b) > 1e-9) count++
  }
  return count
}
