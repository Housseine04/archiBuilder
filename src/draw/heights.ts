import type { Project } from '../core/types'
import { known } from '../core/values'
import { chain, isReadable, rowOf, stopsOf } from './chain'
import type { Look } from './look'
import { line, words, type Box } from './paper'
import { signed } from './plan-rooms'
import { isPresented } from './presentation'
import { countProposedLand } from './project'
import { textWidth } from './text'
import type { Ink, Mark, Spot } from './types'

/** Sizes on paper, in millimetres, for letters of the usual size. */
const FIRST = 8.5
const MARK = { from: 14, length: 28, triangle: 2.2, text: 4 }
/** Between two level marks, so that their figures do not touch, without the height of the figures. */
const APART = 2.8
/** How far the ground is drawn on the left of the building, the strokes under it, and its name from the building. */
const GROUND = { left: 10, step: 2.4, stroke: 1.8, name: 1.5 }
const GROUND_NAME = ['Sol tracé au', 'niveau 0,00']
const OUTSIDE = 'Sol extérieur'
/** Heights this close are one level, in metres. */
const SAME = 0.005

interface LevelMark {
  name: string
  at: number
  ink: Extract<Ink, 'level' | 'proposed'>
}

/**
 * The heights beside a section or a façade: the levels on the right, the storeys and the whole height on the left.
 * `top` is the highest point of the building in metres, or null while a part of it has no volume. `ground` is the height of level ground.
 */
export function heightMarks(project: Project, building: Box, top: number | null, mm: number, look: Look, ground: number | null = null): Mark[] {
  const signOf = (isOpen: boolean): LevelMark['ink'] => (isOpen && !isPresented(project) ? 'proposed' : 'level')
  const own = Object.values(project.levels).flatMap(({ name, elevation }): LevelMark[] => {
    const at = known(elevation)
    return at === undefined ? [] : [{ name, at, ink: signOf(elevation.status === 'proposed') }]
  })
  const isGround = ({ at }: { at: number }) => ground !== null && Math.abs(at - ground) < SAME
  const levels: LevelMark[] = [
    ...own.map((level) => (isGround(level) ? { ...level, name: `${level.name} · ${OUTSIDE}` } : level)),
    ...(ground === null || own.some(isGround) ? [] : [{ name: OUTSIDE, at: ground, ink: signOf(countProposedLand(project) > 0) }]),
  ].sort((a, b) => a.at - b.at)
  const all: LevelMark[] = top === null || levels.some(({ at }) => Math.abs(at - top) < SAME) ? levels : [...levels, { name: 'Point haut', at: top, ink: 'level' as const }].sort((a, b) => a.at - b.at)
  const left = (row: number): Spot => [building.minX - FIRST - look.size.dimension - row * rowOf(look), 0]
  const stops = stopsOf(all.map(({ at }) => at))
  const whole = top === null ? [] : [Math.min(0, stops[0] ?? 0), top]
  const upwards = { direction: [0, 1] as Spot, reach: -3 }
  return [
    ...(look.dimensions.show === 'none' ? [] : [
      ...(isReadable(stops, mm, look) ? chain(stops, mm, { at: left(0), ...upwards }, look) : []),
      ...(stops.length > 2 ? chain(whole, mm, { at: left(1), ...upwards }, look) : []),
    ]),
    ...(look.hides.has('levels') ? [] : levelMarks(all, building.maxX + levelsFrom(look), mm, look)),
  ]
}

/** From the building to the level marks: past the name of the ground. */
const levelsFrom = ({ font, size }: Look) =>
  Math.max(MARK.from, ...GROUND_NAME.map((text) => GROUND.name + textWidth(text, size.label, { font }) + 1))

function levelMarks(levels: readonly LevelMark[], x: number, mm: number, { font, size, texts }: Look): Mark[] {
  const [triangle, beside] = [MARK.triangle * texts, MARK.text * texts]
  // The name of a level stands at the end of its line, past its height.
  const length = Math.max(MARK.length, ...levels.map(({ name, at }) =>
    beside + textWidth(signed(at), size.level, { strong: true, font }) + 2 * texts + textWidth(name, size.dimension, { font })))
  let last = -Infinity
  return levels.flatMap(({ name, at, ink }) => {
    const y = at * mm
    // Close levels are moved apart, with a slanted line that leads back to the true height.
    const row = Math.max(y, last + APART + size.level)
    last = row
    const start = x + 3
    const half = triangle * 0.62
    return [
      line(ink, [[x, y], [start, row], [start + length, row]]),
      { kind: 'area', ink, rings: [[[start + half + 0.4, row], [start + 0.4, row + triangle], [start + 2 * half + 0.4, row + triangle]]] } satisfies Mark,
      words(ink, [start + beside, row + 0.9], signed(at), size.level, { align: 'left', strong: true, font }),
      words('dimension', [start + length, row + 0.9], name, size.dimension, { align: 'right', font }),
    ]
  })
}

/** From where to where the ground is drawn around a building. */
export const landAround = ({ minX, maxX }: Box, look: Look): readonly [left: number, right: number] => [minX - GROUND.left, maxX + levelsFrom(look) - 1]

/**
 * The ground at level 0,00, up to what stands in it, while the project does not say how high the land is around the building.
 * Its name is on the right, where no chain of heights goes down along a basement.
 */
export function groundMarks(building: Box, gap: readonly [from: number, to: number] | null, look: Look): Mark[] {
  const { font, size } = look
  const [left, right] = landAround(building, look)
  const parts: [number, number][] = gap ? [[left, gap[0]], [gap[1], right]] : [[left, right]]
  return [
    ...parts.filter(([from, to]) => to > from).flatMap(([from, to]) => [
      line('cut', [[from, 0], [to, 0]]),
      ...Array.from({ length: Math.floor((to - from) / GROUND.step) }, (_, i) => {
        const x = from + (i + 1) * GROUND.step
        return line('far-edge', [[x, -0.25], [x - GROUND.stroke, -0.25 - GROUND.stroke]])
      }),
    ]),
    ...GROUND_NAME.map((text, i) =>
      words('dimension', [building.maxX + GROUND.name, -GROUND.stroke - 0.3 - size.label * (1 + i * 1.25)], text, size.label, { align: 'left', font })),
  ]
}
