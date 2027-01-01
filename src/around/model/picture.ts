import type { Point } from '../../core/types'
import { GROUND_KINDS, type Extract, type GroundPicture } from '../types'

/** About 30 cm for each place of the picture. The distances keep edges sharp from much nearer. */
const SIZE = 2048
/** Distances are kept up to this many places from an edge. */
const RANGE = 4

/** Draws the streets, pavements, lawns and waters of an extract. `back` goes from the project to the extract. */
export function groundPicture(grounds: Extract['grounds'], reach: number, back: (at: Point) => Point): GroundPicture {
  const distances = new Uint8Array(SIZE * SIZE * 4)
  const toPicture = ([x, y]: Point): Point => [((x + reach) / (2 * reach)) * SIZE, ((y + reach) / (2 * reach)) * SIZE]
  GROUND_KINDS.forEach((kind, channel) => {
    const areas = grounds.filter((one) => one.kind === kind).map(({ area: { outer, holes } }) => [outer, ...holes].map((ring) => ring.map(toPicture)))
    const inside = filled(areas)
    const gaps = gapsOf(areas.flat(), inside)
    for (let i = 0; i < gaps.length; i++) distances[i * 4 + channel] = 128 + Math.round((inside[i] === 1 ? 127 : -128) * (gaps[i]! / RANGE))
  })
  const spot = (at: Point) => toPicture(back(at)).map((v) => v / SIZE) as [number, number]
  const [[c, f], [a, d], [b, e]] = [spot([0, 0]), spot([1, 0]), spot([0, 1])]
  return { distances, size: SIZE, place: [a - c, b - c, c, d - f, e - f, f] }
}

/** 1 for every place whose middle lies in one of the areas. */
function filled(areas: readonly Point[][][]): Uint8Array {
  const inside = new Uint8Array(SIZE * SIZE)
  for (const rings of areas) {
    const crossings = new Map<number, number[]>()
    for (const ring of rings) {
      ring.forEach(([x2, y2], i) => {
        const [x1, y1] = ring[(i || ring.length) - 1]!
        const [low, high] = [Math.max(0, Math.ceil(Math.min(y1, y2) - 0.5)), Math.min(SIZE - 1, Math.ceil(Math.max(y1, y2) - 0.5) - 1)]
        for (let row = low; row <= high; row++) {
          const x = x1 + ((row + 0.5 - y1) / (y2 - y1)) * (x2 - x1)
          const found = crossings.get(row)
          if (found) found.push(x)
          else crossings.set(row, [x])
        }
      })
    }
    for (const [row, found] of crossings) {
      found.sort((a, b) => a - b)
      for (let i = 0; i + 1 < found.length; i += 2) {
        const [from, to] = [Math.max(0, Math.ceil(found[i]! - 0.5)), Math.min(SIZE, Math.ceil(found[i + 1]! - 0.5))]
        if (to > from) inside.fill(1, row * SIZE + from, row * SIZE + to)
      }
    }
  }
  return inside
}

/** How far each place is from the nearest edge, up to RANGE. An edge between two areas that touch is not one. */
function gapsOf(rings: readonly Point[][], inside: Uint8Array): Float32Array {
  const gaps = new Float32Array(SIZE * SIZE).fill(RANGE)
  const at = (x: number, y: number) => inside[Math.min(SIZE - 1, Math.max(0, Math.floor(y))) * SIZE + Math.min(SIZE - 1, Math.max(0, Math.floor(x)))]
  for (const ring of rings) {
    ring.forEach(([x2, y2], i) => {
      const [x1, y1] = ring[(i || ring.length) - 1]!
      const [dx, dy] = [x2 - x1, y2 - y1]
      const long = Math.hypot(dx, dy)
      if (long === 0) return
      const [nx, ny] = [-dy / long, dx / long]
      const [low, high] = [Math.max(0, Math.floor(Math.min(y1, y2) - RANGE)), Math.min(SIZE - 1, Math.ceil(Math.max(y1, y2) + RANGE))]
      for (let row = low; row <= high; row++) {
        // The stretch of this row that is near the edge.
        const y = row + 0.5 - y1
        const [left, right] = [Math.min(x1, x2), Math.max(x1, x2)]
        const middle = Math.abs(dy) > 1e-9 ? x1 + (y / dy) * dx : 0
        const wide = Math.abs(dy) > 1e-9 ? (RANGE * long) / Math.abs(dy) : Infinity
        const [from, to] = [Math.max(0, Math.floor(Math.max(left - RANGE, middle - wide - RANGE))), Math.min(SIZE - 1, Math.ceil(Math.min(right + RANGE, middle + wide + RANGE)))]
        for (let column = from; column <= to; column++) {
          const x = column + 0.5 - x1
          const along = Math.min(1, Math.max(0, (x * dx + y * dy) / (long * long)))
          const gap = Math.hypot(x - along * dx, y - along * dy)
          if (gap >= gaps[row * SIZE + column]!) continue
          const [qx, qy] = [x1 + along * dx, y1 + along * dy]
          if (at(qx + nx, qy + ny) !== at(qx - nx, qy - ny)) gaps[row * SIZE + column] = gap
        }
      }
    })
  }
  return gaps
}
