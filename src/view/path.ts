import type { Spot3 } from './frame'
import type { Floor } from './walk'

/** Distance between the places tried. Two of them can never lie on both sides of a wall. */
const CELL = 0.15
const MOST = 12_000
/** Room wanted on each side of the shoulders. Narrower places are taken when there is no other way, and count for more. */
const EASE = 0.14
const NARROW = 2.5
const AROUND = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]] as const

interface Place {
  spot: Spot3
  easy: boolean
}

interface Node extends Place {
  cost: number
  before: Node | null
  done: boolean
}

/** A way on foot around walls and up stairs. When the end cannot be reached it leads to the nearest place. */
export function findPath(floor: Floor, start: Spot3, end: Spot3): Spot3[] {
  const nodes = new Map<string, Node>()
  const places = new Map<string, { height: number; easy: boolean } | null>()
  const left = (spot: Spot3) => Math.hypot(spot[0] - end[0], spot[1] - end[1], (spot[2] - end[2]) * 2)
  const queue = createQueue<Node>()
  const first: Node = { spot: start, easy: false, cost: 0, before: null, done: false }
  let nearest = first
  queue.push(first, left(start))

  const placeAt = (x: number, y: number, z: number) => {
    // Finer than a riser: what can be reached from one step cannot always be from the next.
    const key = `${x},${y},${Math.round(z * 20)}`
    let place = places.get(key)
    if (place === undefined) {
      const [px, py] = [start[0] + x * CELL, start[1] + y * CELL]
      const height = floor.stand(px, py, z)
      place = height === null ? null : { height, easy: floor.stand(px, py, height, EASE) !== null }
      places.set(key, place)
    }
    return place
  }

  for (let count = 0; count < MOST; count++) {
    const node = queue.pop()
    if (!node) break
    if (node.done) continue
    node.done = true
    if (left(node.spot) < left(nearest.spot)) nearest = node
    if (left(node.spot) < CELL) break
    const [x, y] = [Math.round((node.spot[0] - start[0]) / CELL), Math.round((node.spot[1] - start[1]) / CELL)]
    for (const [dx, dy] of AROUND) {
      const place = placeAt(x + dx, y + dy, node.spot[2])
      if (!place) continue
      const { height, easy } = place
      const key = `${x + dx},${y + dy},${Math.round(height * 2)}`
      const cost = node.cost + CELL * Math.hypot(dx, dy) * (easy ? 1 : NARROW)
      const known = nodes.get(key)
      if (known && known.cost <= cost) continue
      const spot: Spot3 = [start[0] + (x + dx) * CELL, start[1] + (y + dy) * CELL, height]
      if (!easy && !clear(floor, node.spot, spot, false)) continue
      const next: Node = { spot, easy, cost, before: node, done: false }
      nodes.set(key, next)
      queue.push(next, cost + left(next.spot))
    }
  }

  const way: Place[] = left(nearest.spot) < CELL * 1.5 ? [{ spot: end, easy: false }] : []
  for (let node: Node | null = nearest; node; node = node.before) way.unshift(node)
  return straighten(floor, way)
}

/** Leaves out every place that a straight walk makes useless. */
function straighten(floor: Floor, way: Place[]): Spot3[] {
  const kept = [way[0]!.spot]
  let at = 0
  while (at < way.length - 1) {
    let next = Math.min(way.length - 1, at + 60)
    while (next > at + 1 && !clear(floor, way[at]!.spot, way[next]!.spot, way.slice(at + 1, next).every(({ easy }) => easy))) next--
    kept.push(way[next]!.spot)
    at = next
  }
  return kept
}

/** Whether someone who walks straight from one place to the other arrives there, with room around if it must be easy. */
function clear(floor: Floor, from: Spot3, to: Spot3, easy: boolean): boolean {
  const far = Math.hypot(to[0] - from[0], to[1] - from[1])
  const count = Math.ceil(far / 0.075)
  let at = from
  for (let i = 1; i <= count; i++) {
    const [x, y] = [from[0] + ((to[0] - from[0]) * i) / count, from[1] + ((to[1] - from[1]) * i) / count]
    at = floor.walk(at, x - at[0], y - at[1])
    if (Math.hypot(x - at[0], y - at[1]) > 0.04) return false
    const middle = i * 0.075 > EASE && (count - i) * 0.075 > EASE
    if (easy && middle && i % 2 === 0 && floor.stand(...at, EASE) === null) return false
  }
  return Math.abs(at[2] - to[2]) < 0.1
}

/** The entry with the smallest rank comes out first. */
function createQueue<T>() {
  const heap: Array<{ entry: T; rank: number }> = []
  const swap = (i: number, j: number) => ([heap[i], heap[j]] = [heap[j]!, heap[i]!])
  return {
    push(entry: T, rank: number) {
      let i = heap.push({ entry, rank }) - 1
      while (i > 0 && heap[(i - 1) >> 1]!.rank > heap[i]!.rank) {
        swap(i, (i - 1) >> 1)
        i = (i - 1) >> 1
      }
    },
    pop(): T | undefined {
      const top = heap[0]
      const last = heap.pop()
      if (!top || heap.length === 0) return top?.entry
      heap[0] = last!
      for (let i = 0; ; ) {
        const [l, r] = [2 * i + 1, 2 * i + 2]
        const least = r < heap.length && heap[r]!.rank < heap[l]!.rank ? r : l
        if (l >= heap.length || heap[least]!.rank >= heap[i]!.rank) break
        swap(i, least)
        i = least
      }
      return top.entry
    },
  }
}
