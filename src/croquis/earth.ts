import type { Point, SectionLine } from '../core/types'
import { partsOf, region, ringsOf } from '../draw/region'
import type { Spot } from '../draw/types'
import { groundSection } from '../ground'
import { where } from '../plan/arrangement'
import { contains, type Polygon } from '../plan/polygon'
import type { Pad } from './pad'
import { FIELD } from './sketch'
import type { Subject } from './subject'

/** Further and deeper than any building, in metres. */
const FAR = 1000
/** Where the ground stops on the paper, and how far its strokes go into it along its edges. In millimetres. */
const SIDES = { left: 10, right: FIELD.width - 22 }
const EDGE = 9

/** The ground that a section cuts, in metres of the section. */
export interface Earth {
  polygons: Polygon[]
  /** What holds it beside a part that is dug out. */
  walls: Polygon[]
  /** What one walks on. */
  top: Point[][]
  /** The parts of a line behind the cut that the earth does not hide. */
  seen(line: readonly Point[]): Point[][]
}

/** `built` is what the plane shows of the building: what it cuts, and its rooms. */
export function cutEarth({ land: { terrain } }: Subject, section: SectionLine, built: readonly Polygon[]): Earth {
  const cut = terrain ? groundSection(terrain, section) : {
    earth: region([{ outer: [[-FAR, -FAR], [FAR, -FAR], [FAR, 0], [-FAR, 0]], holes: [] }], built), walls: [],
    top: partsOf([[-FAR, 0], [FAR, 0]], built, 'outside').map((points) => ({ points })),
  }
  return { polygons: cut.earth, walls: cut.walls, top: cut.top.map(({ points }) => points), seen: (line) => partsOf(line, cut.earth, 'outside') }
}

/** A heavy line on top, and strokes along everything that the earth touches. */
export function drawEarth(pad: Pad, { polygons, top }: Earth, scale: number, onPaper: (point: Point) => Spot): void {
  const [from] = onPaper([0, 0])
  const [left, right] = [(SIDES.left - from) / scale, (SIDES.right - from) / scale]
  const bottom = Math.min(...polygons.flatMap(({ outer }) => outer.map(([, v]) => v)))
  const deep = EDGE / scale
  const shown = region(polygons, [
    { outer: [[-2 * FAR, -2 * FAR], [left, -2 * FAR], [left, FAR], [-2 * FAR, FAR]], holes: [] }, { outer: [[right, -2 * FAR], [2 * FAR, -2 * FAR], [2 * FAR, FAR], [right, FAR]], holes: [] },
  ])
  const isLimit = ([ax, ay]: Point, [bx, by]: Point) => [left, right].some((at) => Math.abs(ax - at) + Math.abs(bx - at) < 1e-6) || Math.max(ay, by) < bottom + 1e-6
  const strips = shown.flatMap(ringsOf).flatMap((ring) => ring.flatMap((a, i): Polygon[] => {
    const b = ring[(i + 1) % ring.length]!
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length < 1e-6 || isLimit(a, b)) return []
    // The earth is on the left of its edges. The strips go past their ends, so that no corner is left empty.
    const [dx, dy] = [((b[0] - a[0]) / length) * deep, ((b[1] - a[1]) / length) * deep]
    const [from, to]: [Point, Point] = [[a[0] - dx, a[1] - dy], [b[0] + dx, b[1] + dy]]
    return [{ outer: [from, to, [to[0] - dy, to[1] + dx], [from[0] - dy, from[1] + dx]], holes: [] }]
  }))
  const isIn = (all: readonly Polygon[], at: Point) => all.some((one) => contains(one, at))
  for (const { outer, holes } of where([...strips, ...shown], (at) => isIn(strips, at) && isIn(shown, at))) {
    pad.tone([outer, ...holes].map((ring) => ring.map(onPaper)), 'ground', { angle: 45, strength: 1.2 })
  }
  for (const line of top.flatMap((points) => partsOf(points, [{ outer: [[left, -FAR], [right, -FAR], [right, FAR], [left, FAR]], holes: [] }], 'inside'))) {
    const on = line.map(onPaper)
    if (on.length === 2) pad.line(on[0]!, on[1]!, 'cut', { isLoose: false })
    else pad.path(on, 'cut')
  }
}
