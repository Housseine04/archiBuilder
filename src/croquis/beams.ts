import type { Point, SectionLine } from '../core/types'
import { crossed, viewOf } from '../draw/section-plane'
import type { Spot } from '../draw/types'
import { tidy, type Polygon } from '../plan/polygon'
import type { Pad } from './pad'
import { FIELD } from './sketch'
import type { Bay, Subject } from './subject'
import type { Day, SunAt } from './sunlight'

/** Between two places of a window that are tried, in metres. */
const TRIED = 0.05
/** Further than any building, in metres. */
const FAR = 60
/** The sun is drawn this far from the window that it enters, in millimetres. */
const SUN = 46

/** The sun that comes in through one window. */
export interface Beam {
  /** The highest and the lowest ray, from the window to where they stop, in metres of the section. */
  rays: [Point, Point][]
  /** What is lit in the room. */
  lit: Polygon[]
  /** How far from the window the sun reaches. */
  depth: number
  /** Towards the sun, in the plane of the section. */
  sun: Point
}

export function beamsOf({ bays }: Subject, section: SectionLine, { towards }: SunAt, poche: readonly Polygon[]): Beam[] {
  const view = viewOf(section)
  const sun: Point = [towards[0] * view.right[0] + towards[1] * view.right[1], towards[2]]
  if (Math.abs(sun[0]) < 0.1 || sun[1] <= 0) return []
  const sides = poche.flatMap(({ outer, holes }) => [outer, ...holes]).flatMap((ring) => ring.map((a, i) => [a, ring[(i + 1) % ring.length]!] as const))
  return bays.flatMap((bay: Bay): Beam[] => {
    const facing = bay.out[0] * view.right[0] + bay.out[1] * view.right[1]
    const [span] = crossed(section, view, bay.polygon)
    if (!bay.isGlazed || !span || Math.abs(facing) < 0.5 || facing * sun[0] <= 0) return []
    const [outside, inside] = facing > 0 ? [Math.max(...span), Math.min(...span)] : [Math.min(...span), Math.max(...span)]
    // The sun has to pass the outer edge of the wall and the inner one.
    const clear = (v: number) => {
      const start: Point = [inside, v]
      return stop(start, sun, sides) === Infinity
    }
    const heights: number[] = []
    for (let v = bay.low + TRIED / 2; v < bay.high; v += TRIED) if (clear(v)) heights.push(v)
    if (heights.length === 0) return []
    const [low, high] = [heights[0]! - TRIED / 2, heights.at(-1)! + TRIED / 2]
    const down: Point = [-sun[0], -sun[1]]
    const at = (v: number, t: number): Point => [inside + down[0] * t, v + down[1] * t]
    const reach = (v: number) => Math.min(stop([inside, v], down, sides), FAR)
    const lit: Polygon[] = runsOf(heights).map((run) => ({ holes: [], outer: ordered(tidy([
      [inside, run[0]!], [inside, run.at(-1)!], ...[...run].reverse().map((v) => at(v, reach(v))),
    ])) }))
    const rays = [high, low].map((v, i): [Point, Point] => {
      const edge = v + (i === 0 ? -1e-3 : 1e-3)
      return [[outside, v + ((outside - inside) * sun[1]) / sun[0]], at(v, reach(edge))]
    })
    return [{ rays, lit, sun, depth: Math.max(...rays.map(([, [u]]) => Math.abs(u - inside))) }]
  })
}

/** Heights that follow each other. */
function runsOf(heights: readonly number[]): number[][] {
  const runs: number[][] = []
  for (const v of heights) {
    const last = runs.at(-1)
    if (last && v - last.at(-1)! < TRIED * 1.5) last.push(v)
    else runs.push([v])
  }
  return runs.filter((run) => run.length > 1)
}

/** How far a ray goes before something stops it. */
function stop([x, y]: Point, [dx, dy]: Point, sides: readonly (readonly [Point, Point])[]): number {
  let least = Infinity
  for (const [[ax, ay], [bx, by]] of sides) {
    const [ex, ey] = [bx - ax, by - ay]
    const cross = dx * ey - dy * ex
    if (Math.abs(cross) < 1e-9) continue
    const t = ((ax - x) * ey - (ay - y) * ex) / cross
    const s = ((ax - x) * dy - (ay - y) * dx) / cross
    if (t > 1e-3 && s >= 0 && s <= 1) least = Math.min(least, t)
  }
  return least
}

const ordered = (ring: Point[]): Point[] => {
  const turn = ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length]![1] - ring[(i + 1) % ring.length]![0] * y, 0)
  return turn > 0 ? ring : ring.reverse()
}

/** Rays of winter are drawn, those of summer are dashed. Both begin in the sky. */
export function drawRays(pad: Pad, beams: readonly Beam[], day: Day, onPaper: (point: Point) => Spot) {
  const dashes = day === 'summer' ? { dashes: [2.4, 1.4] } : {}
  for (const { rays, sun } of beams) {
    for (const [from, to] of rays) {
      const far: Point = [from[0] + sun[0] * 2.2, from[1] + sun[1] * 2.2]
      pad.line(onPaper(far), onPaper(to), day === 'winter' ? 'edge' : 'fold', { colour: 'idea', isLoose: false, ...dashes })
    }
  }
}

/** Where the sun is drawn: on the way of the highest beam, as far as the paper allows. */
export function sunPlace(beams: readonly Beam[], { towards }: SunAt, right: Point, onPaper: (point: Point) => Spot): Spot | null {
  const highest = [...beams].sort((a, b) => b.rays[0]![0][1] - a.rays[0]![0][1])[0]
  if (!highest) return null
  const [x, y] = onPaper(highest.rays[0]![0])
  const [dx, dy] = [towards[0] * right[0] + towards[1] * right[1], towards[2]]
  const length = Math.hypot(dx, dy)
  const reach = Math.min(SUN / length, dx < 0 ? (x - 20) / -dx : (FIELD.width - 20 - x) / dx, (FIELD.height - 46 - y) / dy) * length
  return [x + (dx / length) * reach, y + (dy / length) * reach]
}

/** On the side from which the sun comes, where no ray passes, or over it at the edge of the paper, clear of the building between two places. */
export function besideSun([x, y]: Spot, wide: number, isLeft: boolean, [west, east]: Spot): Spot {
  const [least, most] = isLeft ? [5, Math.max(5, west - 3 - wide)] : [Math.min(FIELD.width - 5 - wide, east + 3), FIELD.width - 5 - wide]
  const aside = isLeft ? x - 8 - wide : x + 8
  return aside >= 5 && aside + wide <= FIELD.width - 5 ? [aside, y + 1.5] : [Math.min(most, Math.max(least, x - wide / 2)), y + 8]
}
