import type { Command, ElevationView, Id, Point, Project, SectionLine } from '../../core/types'
import { clean, known } from '../../core/values'
import type { Display } from '../../view/types'
import { levelText } from '../number'
import type { PlanLines } from '../parts/plan-picture'

const RAD = Math.PI / 180
/** How far a new section goes beyond the building on each side, as a part of its length. Only the drawing depends on it. */
const BEYOND = 0.1
/** A line that is pulled keeps to the axes of the plan within this angle, in degrees. */
const STRAIGHT = 4

export const whole = (degrees: number) => ((Math.round(degrees) % 360) + 360) % 360
const spot = (x: number, y: number): Point => [clean(Math.round(x * 100) / 100), clean(Math.round(y * 100) / 100)]

/** "Coupe CC" after "Coupe AA" and "Coupe BB". */
export function nextSectionName(project: Project): string {
  // "AA" alone is the same section.
  const taken = new Set(Object.values(project.sections).map(({ name }) => name.replace(/^coupe\s+/i, '').toUpperCase()))
  for (let i = 0; ; i++) {
    const letter = String.fromCharCode(65 + (i % 26))
    const name = `${letter}${letter}${i < 26 ? '' : Math.floor(i / 26) + 1}`
    if (!taken.has(name)) return `Coupe ${name}`
  }
}

/** A new section through the middle of the plan, along its length or across it. It is moved afterwards. */
export function newSection(project: Project, id: Id, plan: PlanLines, isAcross: boolean): Command {
  const { left, top, width, height } = plan
  const [x, y] = [left + width / 2, -(top + height / 2)]
  const [from, to] = isAcross
    ? [spot(x, -(top + height) - height * BEYOND), spot(x, -top + height * BEYOND)]
    : [spot(left - width * BEYOND, y), spot(left + width * (1 + BEYOND), y)]
  return { do: 'add', to: 'sections', entry: { id, name: nextSectionName(project), from, to } }
}

export type SectionPart = 'from' | 'to' | 'line'

/** A section whose end, or the whole of it, was pulled. An end that is almost level or plumb with the other one becomes so. */
export function pulled(section: SectionLine, part: SectionPart, start: Point, now: Point): SectionLine {
  const by: Point = [now[0] - start[0], now[1] - start[1]]
  const shift = ([x, y]: Point) => spot(x + by[0], y + by[1])
  if (part === 'line') return { ...section, from: shift(section.from), to: shift(section.to) }
  const [x, y] = shift(section[part])
  const [otherX, otherY] = section[part === 'from' ? 'to' : 'from']
  const [dx, dy] = [Math.abs(x - otherX), Math.abs(y - otherY)]
  const near = Math.tan(STRAIGHT * RAD)
  return { ...section, [part]: dy < dx * near ? [x, otherY] : dx < dy * near ? [otherX, y] : [x, y] }
}

export function setSection(before: SectionLine, after: SectionLine): Command[] {
  return (['from', 'to'] as const).flatMap((end): Command[] => (String(before[end]) === String(after[end]) ? [] : [{ do: 'set', in: 'sections', id: before.id, field: [end], to: after[end] }]))
}

/** The same cut, seen from the other side: the view looks to the left of the line. */
export const turnSection = ({ id, from, to }: SectionLine): Command[] => [
  // One end after the other would put them for a moment at the same place, which is refused.
  { do: 'set', in: 'sections', id, field: ['from'], to: [to[0] + (to[0] - from[0]), to[1] + (to[1] - from[1])] },
  { do: 'set', in: 'sections', id, field: ['to'], to: from },
  { do: 'set', in: 'sections', id, field: ['from'], to },
]

const COMPASS = ['est', 'nord-est', 'nord', 'nord-ouest', 'ouest', 'sud-ouest', 'sud', 'sud-est']

/** "Façade sud" when the north is known: a façade has the name of the side that it faces. Otherwise its number. */
export function elevationName(project: Project, towards: number): string {
  const north = known(project.settings.north)
  const taken = new Set(Object.values(project.elevations).map(({ name }) => name))
  const faces = north === undefined ? null : `Façade ${COMPASS[Math.round(whole(towards + 180 - north + 90) / 45) % 8]}`
  if (faces && !taken.has(faces)) return faces
  for (let i = taken.size + 1; ; i++) if (!taken.has(`Façade ${i}`)) return `Façade ${i}`
}

/** A new façade, seen from the first side of the plan that has none yet. It is turned afterwards. */
export function newElevation(project: Project, id: Id): Command {
  const taken = new Set(Object.values(project.elevations).map(({ towards }) => whole(towards)))
  const towards = [90, 180, 270, 0].find((side) => !taken.has(side)) ?? 90
  return { do: 'add', to: 'elevations', entry: { id, name: elevationName(project, towards), towards } }
}

export const turnElevation = ({ id }: ElevationView, towards: number): Command[] => [{ do: 'set', in: 'elevations', id, field: ['towards'], to: whole(towards) }]

export const cutText = (cut: NonNullable<Display['cut']>) => (cut.kind === 'horizontal' ? `Coupe à ${levelText(cut.height)}` : 'Coupe verticale')

/** Whether a cut leaves nothing of a storey whose floor is at this height. */
export const isCutAway = (cut: Display['cut'], floor: number | undefined) => cut?.kind === 'horizontal' && floor !== undefined && cut.height <= floor
