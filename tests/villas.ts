import type { Element, Path, Point, Project } from '../src/core/types'
import { sampleVilla } from '../src/samples/villa'

/** From one villa to the next one, in metres: they stand side by side without touching. */
const APART = 30

/** A large building: several copies of the villa of the examples in one project, each `id` of the second one being `id-copy1`. */
export function villas(count: number): Project {
  const villa = sampleVilla()
  const elements = Object.values(villa.elements).flatMap((element) => Array.from({ length: count }, (_, i) => copyOf(element, i)))
  return { ...villa, elements: Object.fromEntries(elements.map((element) => [element.id, element])) }
}

function copyOf(element: Element, i: number): Element {
  if (i === 0) return element
  const at = ([x, y]: Point): Point => [x + i * APART, y]
  const path = (one: Path): Path => ({ ...one, points: one.points.map(at) })
  const id = `${element.id}-copy${i}`
  return {
    ...element, id,
    ...('path' in element && { path: path(element.path) }),
    ...('outline' in element && { outline: path(element.outline) }),
    ...('holes' in element && element.holes && { holes: element.holes.map(path) }),
    ...('at' in element && { at: at(element.at) }),
    ...(element.type === 'opening' && { wall: `${element.wall}-copy${i}` }),
  } as Element
}
