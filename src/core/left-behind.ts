import { elementName, elementNames, list } from './french'
import { distanceTo } from './geometry'
import { sidesOf } from './sides'
import { offsetsOf } from './solids'
import type { Point, Project, Roof, Slab, Wall } from './types'
import { heightOf } from './values'
import { dot, gap, minus } from './vectors'

/** Places this close are on one line, in metres. As for the ends of walls. */
const ON = 0.01
/** The edge of a floor and a wall that have less than this in common only meet at a corner. In metres. */
const SHARED = 0.05
/** A floor under the foot of a wall, or a roof over its top, belongs to it up to this distance. In metres. */
const NEAR = 1

/**
 * What no longer fits once walls have moved or changed their thickness: floors and roofs whose edge was on one of their faces, and walls
 * that no longer touch each other. In French, ready to follow "mais". Nothing moves on its own, so an answer says what it leaves.
 */
export function leftBehind(before: Project, after: Project): string {
  const walls = wallsOf(before)
  const isMoved = (wall: Wall) => after.elements[wall.id] !== wall || String(offsetsOf(before, wall)) !== String(offsetsOf(after, wall))
  const moved = new Set(walls.filter(isMoved))
  if (moved.size === 0) return ''
  const now = (wall: Wall) => after.elements[wall.id] as Wall
  const plates = Object.values(before.elements).filter((element): element is Slab | Roof =>
    (element.type === 'slab' || element.type === 'roof') && after.elements[element.id] === element)
  const staying = plates.filter((plate) => [...moved].some((wall) => isBeside(before, wall, plate)
    && edgesOf(plate).some((edge) => facesUnder(before, wall, edge).some((face) => !facesUnder(after, now(wall), edge).includes(face)))))
  const apart = walls.flatMap((wall) => endsOf(wall).flatMap((end, i) => walls.flatMap((other) =>
    (other !== wall && other.storey === wall.storey && (moved.has(wall) || moved.has(other)) && isIn(before, other, end) && !isIn(after, now(other), endsOf(now(wall))[i]!)
      ? [`${elementName(before, wall)} ne touche plus ${elementName(before, other)}`] : []))))
  return list([...(staying.length > 0 ? [`${elementNames(before, staying)} ${staying.length > 1 ? 'restent' : 'reste'} en place`] : []), ...apart])
}

const wallsOf = ({ elements }: Project) => Object.values(elements).filter((element) => element.type === 'wall')
const endsOf = ({ path: { points } }: Wall): Point[] => [points[0]!, points.at(-1)!]

const isIn = (project: Project, wall: Wall, at: Point) => distanceTo(wall.path, at) <= Math.max(...offsetsOf(project, wall).map(Math.abs)) + ON

type Edge = readonly [Point, Point]
const edgesOf = ({ outline }: Slab | Roof): Edge[] => sidesOf(outline, true).filter(({ isCurved }) => !isCurved).map(({ from, to }) => [from, to])

/** Which faces of a wall, or its path, an edge lies on. */
function facesUnder(project: Project, wall: Wall, edge: Edge): number[] {
  const faces = [...offsetsOf(project, wall), 0]
  return sidesOf(wall.path, false).filter(({ isCurved }) => !isCurved).flatMap(({ from, direction, length }) => {
    const [along, aside] = [edge.map((at) => dot(minus(at, from), direction)), edge.map((at) => dot(minus(at, from), [-direction[1], direction[0]]))]
    const shared = Math.min(length, Math.max(...along)) - Math.max(0, Math.min(...along))
    return shared < Math.min(SHARED, gap(...edge)) ? [] : faces.flatMap((offset, face) => (aside.every((at) => Math.abs(at - offset) <= ON) ? [face] : []))
  })
}

/** Whether a floor or a roof is as high as a wall. What is not known is not a reason to leave it out. */
function isBeside(project: Project, { base, top }: Wall, plate: Slab | Roof): boolean {
  const [foot, head, height] = [heightOf(project, base), heightOf(project, top), heightOf(project, plate.top)]
  return height === undefined || ((foot === undefined || height >= foot - NEAR) && (head === undefined || height <= head + NEAR))
}
