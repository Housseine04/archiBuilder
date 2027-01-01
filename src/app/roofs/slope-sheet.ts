import type { Param, Point, Project, Roof, RoofOpening } from '../../core/types'
import { resolve } from '../../core/values'
import { gap } from '../../edit/plane'
import { outlineOf } from '../../edit/roof-openings'
import { placeIn, sidesOf } from '../../edit/roofs'
import type { RoofNow } from './built'

/** The size of the picture in its own units: room on the left and below for the figures. */
export const SHEET = { width: 340, height: 210, left: 46, right: 20, top: 14, foot: 34 }
/** Where an opening is drawn while its values are unknown, as parts of its slope. It is dashed, with question marks. */
const DRAWN = { position: 0.4, up: 0.3, width: 0.2, length: 0.28 }

/** One slope of a roof as one sees it from outside, from its edge up to its ridge, with the openings in it. */
export interface SlopeSheet {
  /** In the units of the picture, y downwards. */
  slopes: Point[][]
  /** The side itself: the line from which the places are measured. */
  base: readonly [Point, Point]
  others: Point[][]
  own: Point[]
  isWaiting: boolean
  measures: Record<'position' | 'up' | 'width' | 'length', { from: Point; to: Point; value: number | null }>
}

/** Null while the slope is not built: nothing says how high it goes. */
export function sheetOf(project: Project, roof: Roof, now: RoofNow, opening: RoofOpening): SlopeSheet | null {
  const { side } = opening
  const edge = sidesOf(roof)[side]
  if (now.is !== 'built' || !edge || !roof.slopes[side]) return null
  const inSlope = ([x, y]: readonly number[]): Point | null => {
    const place = placeIn(project, roof, side, [x!, y!])
    return place && [place.along, place.up]
  }
  const ring = (points: ReadonlyArray<readonly number[]>) => points.flatMap((point) => [inSlope(point) ?? []].filter((one): one is Point => one.length === 2))
  const slopes = now.made.surfaces[0]!.filter(({ sides }) => sides.includes(side)).map(({ polygon }) => ring(polygon.outer))
  const all = slopes.flat()
  if (all.length === 0) return null
  const [left, right, low, high] = [0, 1].flatMap((axis) => {
    const values = all.map((point) => point[axis]!)
    return [Math.min(...values), Math.max(...values)]
  }) as [number, number, number, number]

  const length = gap(edge.from, edge.to)
  const read = (param: Param) => resolve(project, param) ?? null
  const made = now.made.dormers.find(({ id }) => id === opening.id)
  const values = {
    position: read(opening.position), up: read(opening.up), width: read(opening.width),
    length: opening.kind === 'window' ? read(opening.length) : depthOf(made && outlineOf(project, roof, opening), inSlope),
  }
  const shown = {
    position: values.position ?? length * DRAWN.position, up: values.up ?? high * DRAWN.up,
    width: values.width ?? length * DRAWN.width, length: values.length ?? high * DRAWN.length,
  }
  const scale = Math.min((SHEET.width - SHEET.left - SHEET.right) / (right - left), (SHEET.height - SHEET.top - SHEET.foot) / (high - low))
  // Seen from outside, the start of a side is on the left when the roof is on the left of its direction.
  const isTurned = edge.along[0] * edge.inwards[1] - edge.along[1] * edge.inwards[0] < 0
  const start = SHEET.left + (SHEET.width - SHEET.left - SHEET.right - (right - left) * scale) / 2
  const at = ([along, up]: Point): Point => [start + (isTurned ? right - along : along - left) * scale, SHEET.height - SHEET.foot - (up - low) * scale]
  const box = (from: number, to: number, foot: number, head: number): Point[] => [at([from, foot]), at([to, foot]), at([to, head]), at([from, head])]
  const { position, up, width } = shown
  return {
    slopes: slopes.map((points) => points.map(at)),
    base: [at([0, 0]), at([length, 0])],
    others: (roof.openings ?? []).flatMap((one) => {
      const outline = one.id !== opening.id && one.side === side ? outlineOf(project, roof, one) : null
      return outline ? [ring(outline).map(at)] : []
    }),
    own: box(position, position + width, up, up + shown.length),
    isWaiting: Object.entries(values).some(([name, value]) => value === null && (name !== 'length' || opening.kind === 'window')),
    measures: {
      position: { from: at([0, up + shown.length / 2]), to: at([position, up + shown.length / 2]), value: values.position },
      up: { from: at([position + width / 2, 0]), to: at([position + width / 2, up]), value: values.up },
      width: { from: at([position, up + shown.length]), to: at([position + width, up + shown.length]), value: values.width },
      length: { from: at([position + width, up]), to: at([position + width, up + shown.length]), value: values.length },
    },
  }
}

/** How far a dormer goes up the slope until its own roof ends. */
function depthOf(outline: Point[] | null | undefined, inSlope: (point: Point) => Point | null): number | null {
  const ups = (outline ?? []).flatMap((point) => inSlope(point)?.[1] ?? [])
  return ups.length === 0 ? null : Math.max(...ups) - Math.min(...ups)
}
