import { seenFrom } from '../core/outputs'
import { flatten } from '../core/path'
import type { Element, ElementType, ElevationView, Project, Wall } from '../core/types'
import { outdoorSides } from '../shapes/storeys'
import { viewTowards } from './faces'

const INSIDE: readonly ElementType[] = ['item', 'stair', 'lift']
/** A wall seen exactly from its end does not show its outside. */
const EDGE_ON = 1e-6

/** Which parts a façade shows, for those that have no volume yet and cannot be looked for in the picture. */
export function shownOutside(project: Project, elevation: ElevationView): (element: Element) => boolean {
  const isSeen = seenFrom(project, elevation)
  return (element) => {
    if (INSIDE.includes(element.type) || !isSeen(element.id)) return false
    return element.type !== 'wall' || (element.external && isTurnedTo(project, element, elevation.towards))
  }
}

/** Whether a façade looks at the outside of a wall, and not at its back through the building. */
function isTurnedTo(project: Project, wall: Wall, towards: number): boolean {
  const sides = outdoorSides(project, wall.storey).get(wall.id)
  if (!sides) return true
  const { ahead } = viewTowards(towards)
  const points = flatten(wall.path, false)
  return points.slice(1).some(([x, y], i) => {
    const [ax, ay] = points[i]!
    // How much the left of the wall is turned away from the viewer.
    const away = ((ay - y) * ahead[0] + (x - ax) * ahead[1]) / Math.hypot(x - ax, y - ay)
    return (sides.left && away < -EDGE_ON) || (sides.right && away > EDGE_ON)
  })
}
