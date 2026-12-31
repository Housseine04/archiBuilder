import type { Project } from '../core/types'
import { known } from '../core/values'
import { chain, isReadable, ROW, stopsOf } from './chain'
import { line, words, type Box } from './paper'
import { TEXT } from './pens'
import { signed } from './plan-rooms'
import type { Mark, Spot } from './types'

/** Sizes on paper, in millimetres. */
const FIRST = 11
const MARK = { from: 14, length: 28, triangle: 2.2 }
/** Between two level marks, so that their figures do not touch. */
const APART = 5.4
/** How far the ground is drawn on each side of the building, and the strokes under it. */
const GROUND = { left: 10, right: 13, step: 2.4, stroke: 1.8 }

/**
 * The heights beside a section or a façade: the levels on the right, the storeys and the whole height on the left.
 * `top` is the highest point of the building in metres, or null while a part of it has no volume.
 */
export function heightMarks(project: Project, building: Box, top: number | null, mm: number): Mark[] {
  const levels = Object.values(project.levels)
    .flatMap(({ name, elevation }) => { const at = known(elevation); return at === undefined ? [] : [{ name, at }] })
    .sort((a, b) => a.at - b.at)
  const all = top === null || levels.some(({ at }) => Math.abs(at - top) < 0.005) ? levels : [...levels, { name: 'Point haut', at: top }].sort((a, b) => a.at - b.at)
  const left = (row: number): Spot => [building.minX - FIRST - row * ROW, 0]
  const stops = stopsOf(all.map(({ at }) => at))
  const whole = top === null ? [] : [Math.min(0, stops[0] ?? 0), top]
  const upwards = { direction: [0, 1] as Spot, reach: -3 }
  return [
    ...(isReadable(stops, mm) ? chain(stops, mm, { at: left(0), ...upwards }) : []),
    ...(stops.length > 2 ? chain(whole, mm, { at: left(1), ...upwards }) : []),
    ...levelMarks(all, building.maxX + MARK.from, mm),
  ]
}

function levelMarks(levels: { name: string; at: number }[], x: number, mm: number): Mark[] {
  let last = -Infinity
  return levels.flatMap(({ name, at }) => {
    const y = at * mm
    // Close levels are moved apart, with a slanted line that leads back to the true height.
    const row = Math.max(y, last + APART)
    last = row
    const start = x + 3
    const half = MARK.triangle * 0.62
    return [
      line('level', [[x, y], [start, row], [start + MARK.length, row]]),
      { kind: 'area', ink: 'level', rings: [[[start + half + 0.4, row], [start + 0.4, row + MARK.triangle], [start + 2 * half + 0.4, row + MARK.triangle]]] } satisfies Mark,
      words('level', [start + 4, row + 0.9], signed(at), TEXT.level, { align: 'left', strong: true }),
      words('dimension', [start + MARK.length, row + 0.9], name, TEXT.dimension, { align: 'right' }),
    ]
  })
}

/**
 * The ground at level 0,00, up to what stands in it. The project does not say how high the land is around the building.
 * Its name is on the right, where no chain of heights goes down along a basement.
 */
export function groundMarks(building: Box, gap: readonly [from: number, to: number] | null): Mark[] {
  const [left, right] = [building.minX - GROUND.left, building.maxX + GROUND.right]
  const parts: [number, number][] = gap ? [[left, gap[0]], [gap[1], right]] : [[left, right]]
  return [
    ...parts.filter(([from, to]) => to > from).flatMap(([from, to]) => [
      line('cut', [[from, 0], [to, 0]]),
      ...Array.from({ length: Math.floor((to - from) / GROUND.step) }, (_, i) => {
        const x = from + (i + 1) * GROUND.step
        return line('far-edge', [[x, -0.25], [x - GROUND.stroke, -0.25 - GROUND.stroke]])
      }),
    ]),
    ...['Sol tracé au', 'niveau 0,00'].map((text, i) =>
      words('dimension', [building.maxX + 1.5, -GROUND.stroke - 2.4 - i * TEXT.label * 1.25], text, TEXT.label, { align: 'left' })),
  ]
}
