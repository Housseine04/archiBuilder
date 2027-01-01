import type { Point } from '../core/types'
import { FILL, outlines } from '../draw/cut-marks'
import { line } from '../draw/paper'
import { partsOf, ringsOf } from '../draw/region'
import type { Mark, Spot } from '../draw/types'
import type { Polygon } from '../plan/polygon'
import type { GroundFacade, GroundLine, GroundSection } from './types'

/** Sizes on paper, in millimetres: the strokes of the earth go by three, and the land that carries on is dashed. */
const STROKE = { length: 1.9, apart: 0.85, together: 3, step: 5.2 }
const DASH = { on: 3, off: 1.4 }
const EARTH = '#efe9df'
/** What is buried by less than this, on paper in millimetres, would be lost among the strokes. */
const SHALLOW = 2

/** The marks of the ground, to put under those of the building and over them. */
export interface GroundPaper {
  under: Mark[]
  over: Mark[]
}

/** A section or a façade of the ground, `mm` millimetres of paper for one metre. */
export function groundDrawn(ground: GroundSection | GroundFacade, mm: number): GroundPaper {
  const onPaper = (points: readonly Point[]): Point[] => points.map(([u, v]) => [u * mm, v * mm])
  const shape = ({ outer, holes }: Polygon): Polygon => ({ outer: onPaper(outer), holes: holes.map(onPaper) })
  const top = ground.top.flatMap(({ kind, points }) => topMarks(kind, onPaper(points)))
  if ('buried' in ground) {
    const earth = shape(ground.earth)
    const lines = ground.top.flatMap(({ points }) => onPaper(points).slice(1).map((to, i) => [onPaper(points)[i]!, to] as const))
    const isDeep = ([x, y]: Point) => lines.some(([[ax, ay], [bx, by]]) => ax <= x && bx >= x && ay + ((by - ay) * (x - ax)) / (bx - ax || 1) - y > SHALLOW)
    return { under: [], over: [...strokes(earth, lines), ...ground.buried.map(onPaper).filter((points) => points.some(isDeep)).map((points) => line('hidden', points)), ...top] }
  }
  const earth = ground.earth.map(shape)
  const all = earth.flatMap(ringsOf).flat()
  const [left, right, low] = [Math.min(...all.map(([u]) => u)), Math.max(...all.map(([u]) => u)), Math.min(...all.map(([, v]) => v))]
  const isEnd = ([[au, av], [bu, bv]]: readonly [Point, Point]) =>
    [left, right].some((end) => Math.abs(au - end) + Math.abs(bu - end) < 1e-3) || Math.abs(av - low) + Math.abs(bv - low) < 1e-3
  const walls = ground.walls.map(shape)
  return {
    under: [
      ...earth.map((polygon): Mark => ({ kind: 'area', ink: 'finish', rings: ringsOf(polygon) as Spot[][], colour: EARTH })),
      ...earth.flatMap((polygon) => strokes(polygon, ringsOf(polygon).flatMap(sidesOf).filter((side) => !isEnd(side)))),
      ...ground.before.map((points) => line('above', onPaper(points))),
    ],
    over: [
      ...walls.map((polygon): Mark => ({ kind: 'area', ink: 'cut-fill', rings: ringsOf(polygon) as Spot[][], colour: FILL.structure })),
      ...outlines('cut', walls),
      ...top,
    ],
  }
}

const sidesOf = (ring: readonly Point[]) => ring.map((from, i) => [from, ring[(i + 1) % ring.length]!] as const)

const topMarks = (kind: GroundLine['kind'], points: Point[]): Mark[] =>
  kind === 'extended' ? dashes(points).map((dash) => line('cut', dash)) : [line('cut', points)]

/** Short strokes inside the earth, along its sides. They all have the same slope, so that they read as one material. */
function strokes(earth: Polygon, sides: ReadonlyArray<readonly [Point, Point]>): Mark[] {
  const diagonal = STROKE.length / Math.SQRT2
  let walked = STROKE.step / 2
  return sides.flatMap(([[ax, ay], [bx, by]]): Mark[] => {
    const length = Math.hypot(bx - ax, by - ay)
    const [dx, dy] = [(bx - ax) / length, (by - ay) / length]
    const marks: Mark[] = []
    for (; walked < length; walked += STROKE.step) {
      for (let k = 0; k < STROKE.together; k++) {
        const along = walked + k * STROKE.apart
        if (along > length) break
        const from: Point = [ax + dx * along, ay + dy * along]
        // Whichever way goes into the earth.
        for (const way of [-1, 1]) {
          const to: Point = [from[0] + way * diagonal, from[1] + way * diagonal]
          const [part] = partsOf([from, to], [earth], 'inside')
          if (part && Math.hypot(part[0]![0] - from[0], part[0]![1] - from[1]) < 1e-3) marks.push(line('far-edge', part))
        }
      }
    }
    walked -= length
    return marks
  })
}

function dashes(points: readonly Point[]): Point[][] {
  const found: Point[][] = [[points[0]!]]
  let [isOn, left]: [boolean, number] = [true, DASH.on]
  points.slice(1).forEach((to, i) => {
    let at = points[i]!
    let rest = Math.hypot(to[0] - at[0], to[1] - at[1])
    while (rest > left) {
      const part = left / rest
      at = [at[0] + (to[0] - at[0]) * part, at[1] + (to[1] - at[1]) * part]
      rest -= left
      if (isOn) found.at(-1)!.push(at)
      else found.push([at])
      isOn = !isOn
      left = isOn ? DASH.on : DASH.off
    }
    left -= rest
    if (isOn) found.at(-1)!.push(to)
  })
  return found.filter((dash) => dash.length > 1)
}
