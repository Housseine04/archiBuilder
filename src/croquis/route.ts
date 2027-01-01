import type { Point } from '../core/types'
import { boxOf, type Box, type Polygon } from '../plan/polygon'

<<<<<<< ours
/** Side of the squares on which one walks, in metres, and how many of them there can be: they grow in a building that would have more. */
const CELL = { least: 0.12, most: 1_500_000 }
/** A way begins and ends on a square this close to where it is wanted, in metres. */
const NEAR = 1
=======
/** Side of the squares on which one walks, in metres, and how many times finer the ground is looked at: a thin partition is narrower than a step. */
const CELL = 0.12
const FINE = 6
/** A room and its door meet within this distance, in metres. */
const SEAM = 0.01
>>>>>>> theirs
/** One walks this far from the walls when there is room, in metres, and how much one wants to. */
const SHY = { reach: 0.6, weight: 3 }
/** How often the way is pulled straight, and the cells that it then keeps from the walls. */
const PULL = { times: 400, clear: 2.5 }
/** Of the places of a way, one in this many is kept. */
const KEPT = 6

/** The ways of someone who walks through rooms and doors. */
export interface Walk {
  /** Null when one cannot go there. */
  to(goal: Point): Point[] | null
}

/** Every way that begins at a place. `open` are the rooms and the doors. */
export function walkFrom(start: Point, open: readonly Polygon[]): Walk {
  const box = boxOf(open.flatMap(({ outer }) => outer))
<<<<<<< ours
  const side = Math.max(CELL.least, Math.sqrt(((box.maxX - box.minX) * (box.maxY - box.minY)) / CELL.most))
  const [columns, rows] = [Math.ceil((box.maxX - box.minX) / side) + 1, Math.ceil((box.maxY - box.minY) / side) + 1]
  const centre = (cell: number): Point => [box.minX + (cell % columns) * side, box.minY + Math.floor(cell / columns) * side]
  const free = new Uint8Array(columns * rows)
  for (const polygon of open) {
    const own = boxOf(polygon.outer)
    for (let row = Math.floor((own.minY - box.minY) / side); row <= Math.ceil((own.maxY - box.minY) / side); row++) {
      for (let column = Math.floor((own.minX - box.minX) / side); column <= Math.ceil((own.maxX - box.minX) / side); column++) {
        if (column < 0 || row < 0 || column >= columns || row >= rows) continue
        const cell = row * columns + column
        if (!free[cell] && contains(polygon, centre(cell), 0.02)) free[cell] = 1
      }
    }
=======
  const [columns, rows] = [Math.ceil((box.maxX - box.minX) / CELL) + 1, Math.ceil((box.maxY - box.minY) / CELL) + 1]
  const centre = (cell: number): Point => [box.minX + (cell % columns) * CELL, box.minY + Math.floor(cell / columns) * CELL]
  const ground = groundOf(open, box, CELL / FINE)
  /** Whether nothing closed lies between two cells. */
  const isClear = (column: number, row: number, dx: number, dy: number) => {
    for (let i = 0; i <= FINE; i++) if (!ground(column * FINE + dx * i, row * FINE + dy * i)) return false
    return true
  }
  const free = new Uint8Array(columns * rows)
  for (let cell = 0; cell < free.length; cell++) free[cell] = ground((cell % columns) * FINE, Math.floor(cell / columns) * FINE) ? 1 : 0
  const beside = new Uint8Array(free.length)
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    if (free[row * columns + column] && AROUND.some(([dx, dy]) => !isClear(column, row, dx, dy))) beside[row * columns + column] = 1
>>>>>>> theirs
  }
  const walls = distances(free, beside, columns, rows)
  const nearest = ([x, y]: Point): number => {
    let [best, least] = [-1, NEAR]
    const around = (at: number, count: number) => [Math.max(0, Math.floor((at - NEAR) / side)), Math.min(count - 1, Math.ceil((at + NEAR) / side))] as const
    const [[left, right], [low, high]] = [around(x - box.minX, columns), around(y - box.minY, rows)]
    for (let row = low; row <= high; row++) for (let column = left; column <= right; column++) {
      const cell = row * columns + column
      if (!free[cell]) continue
      const [cx, cy] = centre(cell)
      const distance = Math.hypot(cx - x, cy - y)
      if (distance < least) [best, least] = [cell, distance]
    }
    return best
  }

  const [cost, before] = [new Float64Array(free.length).fill(Infinity), new Int32Array(free.length).fill(-1)]
  const from = nearest(start)
  if (from >= 0) {
    cost[from] = 0
    const waiting = queue()
    waiting.add(from, 0)
    for (let next = waiting.take(); next; next = waiting.take()) {
      if (next.cost > cost[next.cell]!) continue
      const column = next.cell % columns
      for (const [dx, dy] of AROUND) {
        const cell = next.cell + dy * columns + dx
<<<<<<< ours
        if (column + dx < 0 || column + dx >= columns || cell < 0 || cell >= free.length || !free[cell]) continue
        const shy = Math.max(0, 1 - (walls[cell]! * side) / SHY.reach)
=======
        if (column + dx < 0 || column + dx >= columns || cell < 0 || cell >= free.length || !free[cell] || (beside[next.cell] && !isClear(column, Math.floor(next.cell / columns), dx, dy))) continue
        const shy = Math.max(0, 1 - (walls[cell]! * CELL) / SHY.reach)
>>>>>>> theirs
        const total = next.cost + Math.hypot(dx, dy) * (1 + SHY.weight * shy)
        if (total >= cost[cell]!) continue
        cost[cell] = total
        before[cell] = next.cell
        waiting.add(cell, total)
      }
    }
  }
  return {
    to(goal) {
      const end = nearest(goal)
      if (end < 0 || cost[end] === Infinity) return null
      const cells: number[] = []
      for (let cell = end; cell >= 0; cell = before[cell]!) cells.push(cell)
      return pulled([start, ...cells.reverse().slice(1, -1).map(centre), goal])
    },
  }

  /** As someone walks: straight where nothing is in the way, and in one curve around the corners. */
  function pulled(points: Point[]): Point[] {
    const clear = ([x, y]: Point) => walls[Math.round((y - box.minY) / side) * columns + Math.round((x - box.minX) / side)] ?? 0
    const least = points.map((point) => Math.min(PULL.clear, clear(point)))
    for (let time = 0; time < PULL.times; time++) {
      for (let i = 1; i < points.length - 1; i++) {
        const [[ax, ay], [bx, by]] = [points[i - 1]!, points[i + 1]!]
        const middle: Point = [(ax + bx) / 2, (ay + by) / 2]
        if (clear(middle) >= least[i]!) points[i] = middle
      }
    }
    return points.filter((_, i) => i % KEPT === 0 || i === points.length - 1)
  }
}

const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const

/** Which places of the ground are open, by column and by row, `step` apart from the left bottom corner of the box. */
function groundOf(open: readonly Polygon[], box: Box, step: number): (column: number, row: number) => boolean {
  const [columns, rows] = [Math.ceil((box.maxX - box.minX) / step) + 1, Math.ceil((box.maxY - box.minY) / step) + 1]
  const ground = new Uint8Array(columns * rows)
  const fill = (row: number, from: number, to: number) => ground.fill(1, row * columns + Math.max(0, Math.ceil((from - SEAM - box.minX) / step)), row * columns + Math.min(columns - 1, Math.floor((to + SEAM - box.minX) / step)) + 1)
  for (const { outer, holes } of open) for (let row = 0; row < rows; row++) for (const beside of [-SEAM, 0, SEAM]) {
    const y = box.minY + row * step + beside
    const edges = [outer, ...holes].flatMap((ring) => crossings(ring, y)).sort((a, b) => a - b)
    for (let i = 1; i < edges.length; i += 2) fill(row, edges[i - 1]!, edges[i]!)
  }
  return (column, row) => column >= 0 && row >= 0 && column < columns && row < rows && ground[row * columns + column] === 1
}

/** Where the edge of an outline passes at this height. */
const crossings = (ring: readonly Point[], y: number): number[] => ring.flatMap(([bx, by], i) => {
  const [ax, ay] = ring.at(i - 1)!
  return ay > y !== by > y ? [((bx - ax) * (y - ay)) / (by - ay) + ax] : []
})

/** How many cells to the nearest closed one, along rows and columns. A cell with something closed right `beside` it is the last one. */
function distances(free: Uint8Array, beside: Uint8Array, columns: number, rows: number): Float32Array {
  const far = new Float32Array(free.length)
  const at = (column: number, row: number) => (column < 0 || row < 0 || column >= columns || row >= rows ? 0 : far[row * columns + column]!)
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    const cell = row * columns + column
    far[cell] = beside[cell] ? 1 : free[cell] ? Math.min(at(column - 1, row), at(column, row - 1), at(column - 1, row - 1) + 0.4) + 1 : 0
  }
  for (let row = rows - 1; row >= 0; row--) for (let column = columns - 1; column >= 0; column--) {
    const cell = row * columns + column
    far[cell] = Math.min(far[cell]!, at(column + 1, row) + 1, at(column, row + 1) + 1, at(column + 1, row + 1) + 1.4)
  }
  return far
}

/** The cheapest place first. */
function queue() {
  const heap: { cell: number; cost: number }[] = []
  return {
    add(cell: number, cost: number) {
      let i = heap.push({ cell, cost }) - 1
      while (i > 0 && heap[(i - 1) >> 1]!.cost > cost) {
        heap[i] = heap[(i - 1) >> 1]!
        i = (i - 1) >> 1
      }
      heap[i] = { cell, cost }
    },
    take() {
      const first = heap[0]
      const last = heap.pop()
      if (!first || !last || heap.length === 0) return first
      let i = 0
      for (;;) {
        let child = 2 * i + 1
        if (child >= heap.length) break
        if (child + 1 < heap.length && heap[child + 1]!.cost < heap[child]!.cost) child++
        if (heap[child]!.cost >= last.cost) break
        heap[i] = heap[child]!
        i = child
      }
      heap[i] = last
      return first
    },
  }
}
