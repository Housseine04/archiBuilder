import type { Id, Item, Point, Project } from '../src/core/types'
import { furnish } from '../src/edit/furnish'
import { modelOf, sizeOf } from '../src/library'
import { apply } from '../src/project'
import type { Hole } from './furnish-rooms'

/** The project with the furniture of a room, and the items that were added. */
export function furnished(project: Project, room: Id): { project: Project; items: Item[] } {
  const group = furnish(project, room)
  if (!group) return { project, items: [] }
  const after = apply(project, group.commands, 'architect')
  if (!after.ok) throw new Error(after.reason)
  return { project: after.project, items: Object.values(after.project.elements).filter((one): one is Item => one.type === 'item' && !project.elements[one.id]) }
}

export const modelsOf = (items: readonly Item[]): Id[] => items.map(({ model }) => model)
export const count = (items: readonly Item[], model: Id): number => items.filter((item) => item.model === model).length

const radians = (degrees: number) => (degrees * Math.PI) / 180
const size = ({ model, variant }: Item) => sizeOf(modelOf(model)!, variant)

/** From the floor to the item's own axes: x along its width, y towards its back. */
function ownAxes({ at, rotation }: Item, [x, y]: Point): Point {
  const [dx, dy, a] = [x - at[0], y - at[1], radians(rotation)]
  return [dx * Math.cos(a) + dy * Math.sin(a), dy * Math.cos(a) - dx * Math.sin(a)]
}

export function onFloor({ at, rotation }: Item, [x, y]: Point): Point {
  const a = radians(rotation)
  return [at[0] + x * Math.cos(a) - y * Math.sin(a), at[1] + x * Math.sin(a) + y * Math.cos(a)]
}

/** The middle of the back of an item. */
export const backOf = (item: Item): Point => onFloor(item, [0, size(item)[1] / 2])

/** In metres, 0 on the item. Beside a bed with its two bedside tables, 0.50 m deep and not more, the floor is free. */
export function away(item: Item, at: Point): number {
  const [[x, y], [width, depth]] = [ownAxes(item, at), size(item)]
  const toBox = (w: number, from: number) => Math.hypot(Math.max(0, Math.abs(x) - w / 2), Math.max(0, y - depth / 2, from - y))
  if (item.model === 'table-round') return Math.max(0, Math.hypot(x, y) - width / 2)
  if (item.variant === 'stands') return Math.min(toBox(sizeOf(modelOf(item.model)!, 'usual')[0], -depth / 2), toBox(width, depth / 2 - 0.5))
  return toBox(width, -depth / 2)
}

/** Points all over an item, 1 mm within its edge, and no further apart than 8 cm. */
export function pointsOf(item: Item): Point[] {
  const [width, depth] = size(item)
  const [across, deep] = [Math.ceil(width / 0.08), Math.ceil(depth / 0.08)]
  return Array.from({ length: (across + 1) * (deep + 1) }, (_, i) =>
    onFloor(item, [((i % (across + 1)) / across - 0.5) * (width - 0.002), (Math.floor(i / (across + 1)) / deep - 0.5) * (depth - 0.002)]))
    .filter((at) => away(item, at) === 0)
}

export function isWithin(corners: readonly Point[], [x, y]: Point): boolean {
  let isIn = false
  for (const [i, [ax, ay]] of corners.entries()) {
    const [bx, by] = corners[(i + 1) % corners.length]!
    if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) isIn = !isIn
  }
  return isIn
}

function toWalls(corners: readonly Point[], [x, y]: Point): number {
  return Math.min(...corners.map(([ax, ay], i) => {
    const [bx, by] = corners[(i + 1) % corners.length]!
    const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
    return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t)
  }))
}

/** A hole by its two jambs, and the direction into the room. The corners run anticlockwise, so the room is on the left. */
function jambs(corners: readonly Point[], [, wall, at, width]: Hole): { start: Point; along: Point; into: Point; width: number } {
  const [a, b] = [corners[wall - 1]!, corners[wall % corners.length]!]
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  const along: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
  return { start: [a[0] + along[0] * at, a[1] + along[1] * at], along, into: [-along[1], along[0]], width }
}

const WALK = 0.05

/** What is wrong with a furnished room, in words. Written without the code that furnishes, on points of the floor. */
export function faults(corners: readonly Point[], holes: readonly Hole[], items: readonly Item[], passage = 0.6): string[] {
  const found: string[] = []
  const standing = items.filter(({ model }) => model !== 'rug')
  for (const item of items) {
    const points = pointsOf(item)
    if (!points.every((at) => isWithin(corners, at))) found.push(`${item.model} is in a wall`)
    for (const other of standing) {
      if (other.id <= item.id || (item.model === 'rug' && other.model === 'table-rect')) continue
      if (points.some((at) => away(other, at) === 0) || pointsOf(other).some((at) => away(item, at) === 0)) found.push(`${item.model} overlaps ${other.model}`)
    }
  }

  const ways = holes.filter(([kind]) => kind !== 'window').map((hole) => ({ kind: hole[0], ...jambs(corners, hole) }))
  for (const { kind, start, along, into, width } of ways) {
    for (let x = 0.01; x < width; x += 0.05) for (let y = 0.01; y < Math.max(passage, width); y += 0.05) {
      // The leaf turns around the first jamb.
      if (y > passage && !(kind === 'door' && Math.hypot(x, y) < width)) continue
      const at: Point = [start[0] + along[0] * x + into[0] * y, start[1] + along[1] * x + into[1] * y]
      const blocking = items.find((item) => away(item, at) === 0)
      if (blocking) { found.push(`${blocking.model} is in front of a ${kind}`); y = x = Infinity }
    }
  }

  // Somebody of the width of the passage walks from the first door.
  const xs = corners.map(([x]) => x)
  const ys = corners.map(([, y]) => y)
  const [left, low] = [Math.min(...xs), Math.min(...ys)]
  const [columns, rows] = [Math.ceil((Math.max(...xs) - left) / WALK), Math.ceil((Math.max(...ys) - low) / WALK)]
  const placeOf = (index: number): Point => [left + ((index % columns) + 0.5) * WALK, low + (Math.floor(index / columns) + 0.5) * WALK]
  // A cell of the grid is 5 cm wide: that much is not seen.
  const radius = passage / 2 - WALK
  const walk = (things: readonly Item[]) => {
    const free = Array.from({ length: columns * rows }, (_, index) => {
      const at = placeOf(index)
      return isWithin(corners, at) && toWalls(corners, at) > radius && things.every((item) => away(item, at) > radius)
    })
    const near = ({ start, along, into, width }: (typeof ways)[number]) => free.flatMap((isFree, index) => {
      const [x, y] = [placeOf(index)[0] - start[0], placeOf(index)[1] - start[1]]
      const [across, deep] = [x * along[0] + y * along[1], x * into[0] + y * into[1]]
      return isFree && across > 0 && across < width && deep > 0 && deep < passage + WALK ? [index] : []
    })
    const reached = new Set(ways[0] ? near(ways[0]) : [])
    for (const index of reached) {
      for (const next of [index - 1, index + 1, index - columns, index + columns]) if (free[next]) reached.add(next)
    }
    return { reached, arrives: ways.map((way) => near(way).some((index) => reached.has(index))) }
  }
  if (ways.length === 0) return found
  const [empty, now] = [walk([]), walk(standing)]
  empty.arrives.forEach((arrives, i) => { if (arrives && !now.arrives[i]) found.push(`one cannot walk to the ${ways[i]!.kind}`) })
  const reached = [...now.reached].map(placeOf)
  for (const item of standing) {
    if (['plant', 'lamp', 'table-rect', 'table-round', 'outdoor-table'].includes(item.model)) continue
    if (!reached.some((at) => away(item, at) < passage)) found.push(`one cannot walk to the ${item.model}`)
  }
  return found
}
