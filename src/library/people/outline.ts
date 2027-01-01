import type { Point } from '../../core/types'
import { arrange, type Line } from '../../plan/arrangement'
import { area, contains, tidy, type Polygon } from '../../plan/polygon'

/** What is left out of a drawing: corners this close to the line, in metres, and parts or holes this small, in square metres. */
export interface Fineness { corner: number; hole: number }
/** Corners keep to a step, so that edges which only almost meet do meet. Where edges still run too close to tell them apart, the next step is tried. */
const STEPS = [1e-5, 1.7e-5, 2.9e-5, 5.3e-5, 1.1e-4, 2.3e-4]

/** A face that is seen this much from the side does not count, in square metres. */
const SLIVER = 6e-6

interface Flat { points: Point[]; indices: ArrayLike<number> }
type Triangle = readonly [Point, Point, Point]

const signed = ([a, b, c]: Triangle) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

const covers = (triangle: Triangle, x: number, y: number) =>
  triangle.every((a, i) => { const b = triangle[(i + 1) % 3]!; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0 })

/** Around closed volumes that are seen flat. A face that is seen turns anticlockwise. */
export function outlineOf(volumes: readonly Flat[], fine: Fineness): Polygon[] {
  let best: { found: Polygon[]; missed: number } | undefined
  for (const step of STEPS) {
    const one = around(volumes, step)
    if (!best || one.missed < best.missed) best = one
    if (best.missed === 0) break
  }
  return best!.found.filter(({ outer }) => area({ outer, holes: [] }) > fine.corner ** 2).map((polygon) => drawn(polygon, fine))
}

/** `missed` counts the faces that are seen and not in what is found. */
function around(volumes: readonly Flat[], step: number): { found: Polygon[]; missed: number } {
  const seen: Triangle[] = []
  const lines: Line[] = []
  for (const { points, indices } of volumes) {
    const corners = points.map(([x, y]): Point => [Math.round(x / step) * step, Math.round(y / step) * step])
    // An edge between two faces that are seen is run through both ways. What is left is the edge of the volume.
    const edges = new Map<string, Line>()
    for (let i = 0; i < indices.length; i += 3) {
      const face = [indices[i]!, indices[i + 1]!, indices[i + 2]!]
      const triangle = face.map((corner) => corners[corner]!) as unknown as Triangle
      if (signed(triangle) <= 0) continue
      seen.push(triangle)
      face.forEach((from, side) => {
        const to = face[(side + 1) % 3]!
        if (!edges.delete(`${to}/${from}`)) edges.set(`${from}/${to}`, { points: [corners[from]!, corners[to]!], closed: false })
      })
    }
    lines.push(...edges.values())
  }
  const inside = (x: number, y: number) => seen.some((triangle) => covers(triangle, x, y))
  const reach = step / 2
  const { faces } = arrange(lines, ([x, y], [dx, dy]) => inside(x - dy * reach, y + dx * reach) !== inside(x + dy * reach, y - dx * reach))
  const found = faces().flatMap(({ polygon, inside: at }) => (inside(...at) ? [polygon] : []))
  const isMissed = (triangle: Triangle) => {
    const middle: Point = [(triangle[0][0] + triangle[1][0] + triangle[2][0]) / 3, (triangle[0][1] + triangle[1][1] + triangle[2][1]) / 3]
    return signed(triangle) > SLIVER && !found.some((polygon) => contains(polygon, middle))
  }
  return { found, missed: seen.filter(isMissed).length }
}

const drawn = ({ outer, holes }: Polygon, { corner, hole: smallest }: Fineness): Polygon =>
  ({ outer: simpler(tidy(outer), corner), holes: holes.filter((hole) => area({ outer: hole, holes: [] }) > smallest).map((hole) => simpler(tidy(hole), corner)) })

/** Cut in two at the corner that is the furthest from the first one. */
function simpler(ring: readonly Point[], least: number): Point[] {
  const away = ring.map((at) => gap(at, ring[0]!))
  const far = away.indexOf(Math.max(...away))
  return [...between(ring.slice(0, far + 1), least), ...between([...ring.slice(far), ring[0]!], least)]
}

/** The line without its last corner, nor those that stand closer than `least` to the straight way. */
function between(line: readonly Point[], least: number): Point[] {
  const [a, b] = [line[0]!, line.at(-1)!]
  const length = gap(a, b) || 1
  let [worst, most] = [0, least]
  line.forEach(([x, y], i) => {
    const off = Math.abs((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / length
    if (off > most) [worst, most] = [i, off]
  })
  return worst === 0 ? [a] : [...between(line.slice(0, worst + 1), least), ...between(line.slice(worst), least)]
}

const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
