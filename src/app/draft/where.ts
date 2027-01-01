import type { Element, Id, Point, Project } from '../../core/types'
import { find, resolve } from '../../core/values'
import { modelOf, sizeOf } from '../../library'
import { flatten, pathLength, pointAt } from '../../plan'
import { boxOf, type Box } from '../../plan/polygon'
import type { Size, Spot } from './view'

/** Around some elements or section lines on the plan, in metres. Null when none of them has a place. */
export function boxAround(project: Project, ids: readonly Id[]): Box | null {
  const points = ids.flatMap((id) => {
    const section = find(project.sections, id)
    if (section) return [section.from, section.to]
    const element = find(project.elements, id)
    return element ? placesOf(project, element) : []
  })
  return points.length > 0 ? boxOf(points) : null
}

function placesOf(project: Project, element: Element): Point[] {
  if ('outline' in element) return flatten(element.outline, true)
  if ('path' in element) return flatten(element.path, false)
  if (element.type === 'opening') {
    const wall = find(project.elements, element.wall)
    if (wall?.type !== 'wall') return []
    const [from, width] = [resolve(project, element.position) ?? pathLength(wall.path) / 2, resolve(project, element.width) ?? 0]
    const [a, b] = [pointAt(wall.path, from), pointAt(wall.path, from + width)]
    // With the room that the leaf of a door sweeps.
    const sweep = element.leaf ? (width / (element.leaf.double ? 2 : 1)) * (element.leaf.side === 'left' ? 1 : -1) : 0
    return [a, b].flatMap(({ at: [x, y], direction: [dx, dy] }): Point[] => [[x, y], [x - dy * sweep, y + dx * sweep]])
  }
  const [x, y] = element.at
  if (element.type === 'room') return [[x, y]]
  const model = modelOf(element.model)
  if (!model) return [[x, y]]
  const [width, depth] = sizeOf(model, element.variant)
  const [half, turn] = [[(width * (element.scale?.[0] ?? 1)) / 2, (depth * (element.scale?.[1] ?? 1)) / 2] as const, (element.rotation * Math.PI) / 180]
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]): Point => {
    const [a, b] = [u! * half[0], v! * half[1]]
    return [x + a * Math.cos(turn) - b * Math.sin(turn), y + a * Math.sin(turn) + b * Math.cos(turn)]
  })
}

/** What a bar belongs to, in pixels from the top left corner of the plan. */
export type Around = Record<'left' | 'top' | 'right' | 'bottom', number>

/** In pixels: between the selection and its bar, and between the bar and the edge of the plan. */
const AIR = 26
const EDGE = 8
/** The hand is wider than its tip. */
const HAND = 40
/** Between the bar and a figure. */
const GAP = 6
/** A lower plan has no room above and under what is chosen: its bars stay along its edges. */
const LOW = 400
/** The choice of the storey, in the top right corner, while it is a single button. */
const STOREYS: Size = { width: 130, height: 60 }
/** What the figures of what is chosen or made take along the lower edge. */
export const DOCK = 66

export const isLowPlan = ({ height }: Size) => height < LOW

/** Whether two places are on each other, or nearer than `gap`. */
export const overlap = (a: Around, b: Around, gap = 0): boolean =>
  a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap

<<<<<<< ours
/** Under the middle of the plan. `foot` is taken by something else along the lower edge. */
export const atFoot = (own: Size, size: Size, foot = 0): Spot => [Math.max(EDGE, (size.width - own.width) / 2), size.height - foot - own.height - EDGE]

/**
 * Above what it belongs to, because the hand comes from below. Under it, or at the top of the plan, when there is no room. Beside the choice
 * of the storey when it fits there.
 */
export function barAt(around: Around, own: Size, size: Size, tip: Spot | null, figures: readonly Around[] = [], foot = 0, storeys = STOREYS): Spot {
  if (isLowPlan(size)) return cornerFor([around, ...figures], own, size)
  const middle = Math.max(EDGE, Math.min((around.left + around.right) / 2 - own.width / 2, size.width - own.width - EDGE))
  const beside = size.width - storeys.width - own.width
  const place = besideIt(middle, around, own, size, tip, figures, foot)
  return place[1] < storeys.height && middle > beside && beside >= EDGE ? besideIt(beside, around, own, size, tip, figures, foot) : place
=======
/** At the foot of the plan, where the figures of a tool are too, or at its top: never over what is drawn, where the next touch may go. Null when it covers both. */
export function besideAll(drawn: Around, own: Size, size: Size): Spot | null {
  const x = Math.max(EDGE, (size.width - own.width) / 2)
  const isFree = (y: number) => !overlap({ left: x, top: y, right: x + own.width, bottom: y + own.height }, drawn)
  return [size.height - own.height - EDGE, EDGE].filter(isFree).map((y): Spot => [x, y])[0] ?? null
>>>>>>> theirs
}

function besideIt(x: number, { top, bottom }: Around, own: Size, size: Size, tip: Spot | null, figures: readonly Around[], foot: number): Spot {
  const covered = (y: number) => figures.filter((one) => overlap({ left: x, top: y, right: x + own.width, bottom: y + own.height }, one))
  let [above, below] = [Math.min(top - AIR, size.height - foot - EDGE) - own.height, bottom + AIR]
  // The figures beside the selection stay readable, and can be touched.
  for (let found; (found = covered(above)).length > 0;) above = Math.min(...found.map((one) => one.top)) - GAP - own.height
  for (let found; (found = covered(below)).length > 0;) below = Math.max(...found.map((one) => one.bottom)) + GAP
  const isUnderHand = tip !== null && tip[1] <= below && tip[0] >= x - HAND && tip[0] <= x + own.width + HAND
  if (above >= EDGE) return [x, above]
  return [x, below + own.height <= size.height - foot - EDGE && !isUnderHand ? below : EDGE]
}

/** At the top of a low plan: in the first corner where it covers nothing of what is chosen. */
function cornerFor(taken: readonly Around[], own: Size, { width }: Size): Spot {
  const ends = [EDGE, width - own.width - EDGE - STOREYS.width, width - own.width - EDGE].filter((x) => x >= EDGE)
  const isFree = (x: number) => !taken.some((one) => overlap({ left: x, top: EDGE, right: x + own.width, bottom: EDGE + own.height }, one))
  return [ends.find(isFree) ?? EDGE, EDGE]
}
