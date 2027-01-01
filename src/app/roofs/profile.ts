import type { Point, Project, Roof } from '../../core/types'
import { resolve } from '../../core/values'
import { gap } from '../../edit/plane'
import { sidesOf } from '../../edit/roofs'

/** The size of the picture in its own units, and where its parts stand. */
export const PROFILE = { width: 340, height: 186, side: 44, top: 22, foot: 38 }
/** What is drawn of a value while it is unknown, as a part of the picture. It is dashed, with a question mark: it says nothing of the roof. */
const DRAWN = { slope: 32, upper: 14, overhang: 0.09, gable: 0.14, height: 0.22 }

/** One measure of the picture. `value` is null while it is unknown. */
export interface Measure {
  name: 'slope' | 'overhang' | 'gable' | 'height' | 'upper'
  value: number | null
  from: Point
  to: Point
}

/** A cut through the roof, square to one side: the line of its top, from the overhang on the left to its highest place. */
export interface Profile {
  /** In the units of the picture, y downwards. */
  line: Point[]
  /** Where the line turns from one slope to the next one. */
  bend: Point | null
  /** The foot of the slope, over the edge of the walls, and the top of the wall. */
  start: Point
  wall: Point
  measures: Measure[]
}

const RAD = Math.PI / 180

/** `reach` is how far the slope goes in plan, in metres. A gable is seen along its ridge. */
export function profileOf(project: Project, roof: Roof, side: number, reach: number): Profile {
  const own = roof.sides?.[side] ?? {}
  const read = (param: Parameters<typeof resolve>[1] | undefined) => (param === undefined ? undefined : resolve(project, param) ?? null)
  const [slope, overhang, gable, height, upper] = [read(roof.slopes[side]), read(own.overhang), read(own.gable), read(own.upper?.height), read(own.upper?.slope)]
  const past = overhang === undefined ? 0 : overhang ?? reach * DRAWN.overhang
  const up = gable === undefined ? 0 : gable ?? reach * DRAWN.gable
  const first = slope === undefined ? 0 : Math.tan((slope ?? DRAWN.slope) * RAD)
  const bend = own.upper && slope !== undefined ? height ?? reach * DRAWN.height : null
  const turn = bend === null ? reach : Math.min(reach, bend / first)
  const second = Math.tan((upper ?? DRAWN.upper) * RAD)
  const line: Point[] = [[-past, up - past * first], [turn, up + turn * first], ...(turn < reach ? [[reach, up + turn * first + (reach - turn) * second] as Point] : [])]

  const { width, height: tall, side: edge, top, foot } = PROFILE
  const [high, low] = [Math.max(...line.map(([, y]) => y)), Math.min(0, line[0]![1])]
  const scale = Math.min((width - 2 * edge) / (reach + past), (tall - top - foot) / Math.max(high - low, reach * 0.05))
  const left = (width - (reach + past) * scale) / 2
  const at = ([x, y]: Point): Point => [left + (x + past) * scale, tall - foot - (y - low) * scale]
  const highest = at([0, up])
  const measures: Measure[] = [
    ...(slope === undefined ? [] : [{ name: 'slope', value: slope, from: at([turn * 0.18, up + turn * 0.18 * first]), to: at([Math.min(turn, reach) * 0.72, up + turn * 0.72 * first]) } satisfies Measure]),
    ...(overhang === undefined ? [] : [{ name: 'overhang', value: overhang, from: at([-past, 0]), to: at([0, 0]) } satisfies Measure]),
    ...(gable === undefined ? [] : [{ name: 'gable', value: gable, from: at([0, 0]), to: highest } satisfies Measure]),
    ...(bend === null ? [] : [
      { name: 'height', value: height ?? null, from: at([turn, up]), to: at([turn, up + turn * first]) } satisfies Measure,
      ...(turn < reach ? [{ name: 'upper', value: upper ?? null, from: at([turn, up + turn * first]), to: at([reach, up + turn * first + (reach - turn) * second]) } satisfies Measure] : []),
    ]),
  ]
  return { line: line.map(at), bend: turn < reach ? at([turn, up + turn * first]) : null, start: highest, wall: at([0, 0]), measures }
}

/** How far the slope of a side goes in plan: as it is built, or else to the middle of the roof. */
export function reachOf(roof: Roof, side: number, planes: ReadonlyArray<{ sides: readonly number[]; polygon: { outer: Point[] } }>): number {
  const all = sidesOf(roof)
  const { from, inwards } = all[side]!
  const into = ([x, y]: Point) => (x - from[0]) * inwards[0] + (y - from[1]) * inwards[1]
  const own = planes.filter(({ sides }) => sides.includes(side)).flatMap(({ polygon }) => polygon.outer.map(into))
  return own.length > 0 ? Math.max(...own) : Math.max(...all.map(({ from: at }) => into(at)), gap(all[side]!.from, all[side]!.to) / 10) / 2
}
