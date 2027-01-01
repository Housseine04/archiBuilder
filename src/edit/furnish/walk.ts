import type { Point } from '../../core/types'
import { boxOf, contains } from '../../plan/polygon'
import { ofAngle } from '../plane'
import { distance, holds, type Shape } from './shapes'
import type { Space } from './space'

/** Where a person can stand in a room: a grid along its walls. 1 where the middle of a person can be. */
export interface Ground {
  columns: number
  rows: number
  /** In metres. */
  step: number
  /** The corner of the grid, and its direction. The grid has its own axes, turned like the room. */
  corner: Point
  along: Point
  free: Uint8Array
}

const STEP = 0.05
/** Larger rooms are looked at less closely. */
const MOST_CELLS = 15_000

const toGrid = ([x, y]: Point, [ux, uy]: Point): Point => [x * ux + y * uy, y * ux - x * uy]
const fromGrid = ([x, y]: Point, [ux, uy]: Point): Point => [x * ux - y * uy, x * uy + y * ux]

/** The ground of a room before it is furnished. */
export function groundOf({ floor, voids, solids, rotation }: Space, passage: number): Ground {
  const along = ofAngle(rotation)
  const { minX, minY, maxX, maxY } = boxOf(floor.outer.map((at) => toGrid(at, along)))
  const step = Math.max(STEP, Math.sqrt(((maxX - minX) * (maxY - minY)) / MOST_CELLS))
  const [columns, rows] = [Math.ceil((maxX - minX) / step), Math.ceil((maxY - minY) / step)]
  const free = new Uint8Array(columns * rows)
  for (let index = 0; index < free.length; index++) {
    const column = index % columns
    const at = fromGrid([minX + (column + 0.5) * step, minY + ((index - column) / columns + 0.5) * step], along)
    if (contains(floor, at, -passage / 2) && !voids.some((hole) => contains(hole, at, passage / 2))) free[index] = 1
  }
  return without({ columns, rows, step, corner: [minX, minY], along, free }, solids, passage)
}

/** The ground that is left once something stands on it. */
export function without(ground: Ground, solids: readonly Shape[], passage: number): Ground {
  const free = ground.free.slice()
  for (const solid of solids) each(ground, solid, passage / 2, (index, x, y, shape) => {
    if (free[index] && distance(x, y, shape) < passage / 2) free[index] = 0
  })
  return { ...ground, free }
}

/** Visits the cells around a shape, which is given in the axes of the grid. */
function each({ columns, rows, step, corner, along }: Ground, shape: Shape, margin: number, visit: (index: number, x: number, y: number, shape: Shape) => void): void {
  const own = shape.map((at) => toGrid(at, along))
  const { minX, minY, maxX, maxY } = boxOf(own)
  const first = Math.max(0, Math.floor((minX - margin - corner[0]) / step))
  const last = Math.min(columns - 1, Math.floor((maxX + margin - corner[0]) / step))
  for (let row = Math.max(0, Math.floor((minY - margin - corner[1]) / step)); row <= Math.min(rows - 1, Math.floor((maxY + margin - corner[1]) / step)); row++) {
    for (let column = first; column <= last; column++) {
      visit(row * columns + column, corner[0] + (column + 0.5) * step, corner[1] + (row + 0.5) * step, own)
    }
  }
}

/** Numbers the parts of the ground between which one cannot walk. 0 is where one cannot stand, such as the border of the grid, along the walls. */
export function partsOf({ columns, free }: Ground): Uint16Array {
  const parts = new Uint16Array(free.length)
  const left = new Int32Array(free.length)
  const around = [-columns - 1, -columns, -columns + 1, -1, 1, columns - 1, columns, columns + 1]
  let count = 0
  for (let first = 0; first < free.length; first++) {
    if (!free[first] || parts[first]) continue
    parts[first] = ++count
    left[0] = first
    for (let size = 1; size > 0;) {
      const index = left[--size]!
      for (let i = 0; i < 8; i++) {
        const next = index + around[i]!
        if (!free[next] || parts[next]) continue
        parts[next] = count
        left[size++] = next
      }
    }
  }
  return parts
}

/** The parts of the ground that a shape reaches. */
export function partsIn(ground: Ground, parts: Uint16Array, shape: Shape): Set<number> {
  const found = new Set<number>()
  each(ground, shape, 0, (index, x, y, own) => {
    if (parts[index] && !found.has(parts[index]) && holds(own, x, y)) found.add(parts[index])
  })
  return found
}
