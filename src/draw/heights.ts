import type { Id, Project } from '../core/types'
import { byId, known } from '../core/values'
import { roofOf } from '../roofs'
import { isSloped, spanOf, topOfBuilding } from '../shapes/roofs'
import { chain, isReadable, rowOf, stopsOf, strokeOf } from './chain'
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
const RIDGE = 'Faîte'
/** Heights this close are one level, in metres. */
const SAME = 0.005
/** A line this close to a ridge is the ridge. In metres. */
const ON = 0.001

interface LevelMark {
  name: string
  at: number
  ink: Extract<Ink, 'level' | 'proposed'>
}

/** What a drawing shows over the levels, in metres. */
export interface Tops {
  /** Its highest point. Null while a part of the building has no volume. */
  highest: number | null
  ridges: { name: string; at: number }[]
}

/** They are calculated: their height is given to the centimetre. */
const toCentimetres = (height: number) => Math.round(height * 100) / 100

/**
 * The highest point of a drawing, and the ridges that it shows. A section can leave the top of the building, or a ridge, behind the one who
 * looks. `shown` are the elements in it.
 */
export function topsOf(project: Project, shown: ReadonlySet<Id>, drawn: readonly Mark[], mm: number): Tops {
  const heights = drawn.flatMap((mark) => (mark.kind === 'line' ? mark.points : mark.kind === 'area' ? mark.rings.flat() : [])).map(([, y]) => y / mm)
  const [whole, reach] = [topOfBuilding(project), heights.reduce((high, one) => Math.max(high, one), -Infinity)]
  const ridges = [...shown].flatMap((id) => project.elements[id] ?? []).sort(byId).flatMap((roof) => {
    const answer = roof.type === 'roof' && isSloped(roof) ? roofOf(project, roof) : undefined
    const at = answer?.ok ? spanOf(answer.made).highest : undefined
    return at !== undefined && heights.some((one) => Math.abs(one - at) < ON) ? [{ roof: roof.name, at: toCentimetres(at) }] : []
  })
  const isOne = ridges.every(({ at }) => at === ridges[0]!.at)
  return {
    highest: whole === null || reach > whole - 2 * SAME ? whole : toCentimetres(reach),
    ridges: isOne ? ridges.slice(0, 1).map(({ at }) => ({ name: RIDGE, at })) : ridges.map(({ roof, at }) => ({ name: roof ? `${RIDGE} · ${roof}` : RIDGE, at })),
  }
}

/**
 * The heights beside a section or a façade: the levels on the right, the storeys and the whole height on the left.
 * `ground` is the height of level ground.
 */
export function heightMarks(project: Project, building: Box, { highest: top, ridges }: Tops, mm: number, look: Look, ground: number | null = null): Mark[] {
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
  const all = [...(top === null ? [] : [{ name: 'Point haut', at: top }]), ...ridges]
    .reduce<LevelMark[]>((marks, one) => (marks.some(({ at }) => Math.abs(at - one.at) < SAME) ? marks : [...marks, { ...one, ink: 'level' }]), levels)
    .toSorted((a, b) => a.at - b.at)
  const left = (row: number) => ({ at: [building.minX - FIRST - look.size.dimension - row * rowOf(look), 0] as Spot, direction: [0, 1] as Spot, reach: -strokeOf(row) })
  const stops = stopsOf(all.map(({ at }) => at))
  const whole = top === null ? [] : [Math.min(0, stops[0] ?? 0), top]
  return [
    ...(look.dimensions.show === 'none' ? [] : [
      ...(isReadable(stops, mm, look) ? chain(stops, mm, left(0), look) : []),
      ...(stops.length > 2 ? chain(whole, mm, left(1), look) : []),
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
