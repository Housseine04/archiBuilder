import type { Element, Opening, Path, Point } from './types'
import { clean } from './values'

/** An element with all its points somewhere else. An opening only has a place on its wall. */
export function moved(element: Exclude<Element, Opening>, by: Point): Element {
  const point = ([x, y]: Point): Point => [clean(x + by[0]), clean(y + by[1])]
  const path = (line: Path): Path => ({
    ...line, points: line.points.map(point), ...(line.sources && { sources: line.sources.map(({ at, seen }) => ({ at: point(at), seen })) }),
  })
  switch (element.type) {
    case 'wall': case 'stair': case 'railing': case 'limit':
      return { ...element, path: path(element.path) }
    case 'slab': case 'roof':
      return { ...element, outline: path(element.outline), holes: element.holes.map(path) }
    case 'footing':
      return { ...element, outline: path(element.outline), ...(element.holes && { holes: element.holes.map(path) }) }
    case 'pillar': case 'lift':
      return { ...element, outline: path(element.outline) }
    case 'room': case 'item':
      return { ...element, at: point(element.at) }
  }
}
