import { flatten } from '../core/path'
import type { LandMark, Point } from '../core/types'
import { signed } from '../draw/plan-rooms'
import { partsOf } from '../draw/region'
import type { Spot } from '../draw/types'
import { boxOf, type Polygon } from '../plan/polygon'
import { write, writtenWidth } from './lettering'
import type { Pad } from './pad'
import type { Subject } from './subject'

/** Strokes of the limits of the plot and of the lines of the land, and the paper between them, in millimetres. */
const LIMIT = [9, 1.6, 1.2, 1.6]
const LINE = [3, 1.6]
/** Of the heights, and of the cross where one is given, in millimetres. */
const SIZE = 2.3
const CROSS = 1.1
/** Smaller differences are not written, in metres. */
const SAME = 0.005

/** The limits of the plot and the heights that the architect gives, as far as the circle of the horizon. */
export function drawPlot(pad: Pad, { project, land }: Subject, { middle: [cx, cy], radius }: { middle: Spot; radius: number }, onPaper: (point: Point) => Spot): void {
  const { ground } = project.settings
  if (!ground) return
  const circle: Polygon = { outer: Array.from({ length: 96 }, (_, i): Point => [cx + radius * Math.cos((i * Math.PI) / 48), cy + radius * Math.sin((i * Math.PI) / 48)]), holes: [] }
  const inside = (points: readonly Point[]) => partsOf(points.map(onPaper), [circle], 'inside')
  const limit = flatten(ground.outline, true)
  for (const part of inside([...limit, limit[0]!])) pad.path(part, 'fold', { dashes: LIMIT })
  for (const mark of ground.marks) {
    if (mark.kind === 'line') for (const part of inside(flatten(mark.path, false))) pad.path(part, 'thin', { dashes: LINE })
    for (const place of placesOf(mark)) {
      const [x, y] = onPaper(place)
      const text = signed(toCentimetres(land.heightAt(place)))
      const half = writtenWidth(text, SIZE) / 2 + 0.6
      if (!land.terrain || Math.hypot(x - cx, y - cy) + half > radius) continue
      for (const way of [-1, 1]) pad.line([x - CROSS, y - way * CROSS], [x + CROSS, y + way * CROSS], 'fold', { isLoose: false })
      pad.paper([[[x - half, y + 1.4], [x + half, y + 1.4], [x + half, y + 2.6 + SIZE], [x - half, y + 2.6 + SIZE]]])
      write(pad, [text], [x, y + 2], { size: SIZE, align: 'centre' })
    }
  }
}

/** Where the height of a mark is written: in the middle of an area, and at both ends of a line that is not level. */
function placesOf(mark: LandMark): Point[] {
  if (mark.kind === 'point') return [mark.at]
  if (mark.kind === 'flat') {
    const { minX, maxX, minY, maxY } = boxOf(flatten(mark.outline, true))
    return [[(minX + maxX) / 2, (minY + maxY) / 2]]
  }
  const { points } = mark.path
  const [a, b] = [points[0]!, points.at(-1)!]
  const between = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  return mark.end ? [between(0.3), between(0.7)] : [points.length === 2 ? between(0.5) : points[Math.floor(points.length / 2)]!]
}

/** How high the ground is at the foot of the building. */
export function groundText(heights: readonly number[]): string {
  const [low, high] = [Math.min(...heights), Math.max(...heights)].map(toCentimetres) as [number, number]
  return high - low < SAME ? `Sol à ${signed(low)}` : `Sol de ${signed(low)} à ${signed(high)} au pied du bâtiment`
}

const toCentimetres = (height: number) => Math.round(height * 100) / 100
