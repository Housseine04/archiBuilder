import type { Command, Dig, Field, Id, LandMark, Param, Path, Point, Project, Value } from '../../core/types'
import { quoted } from '../../core/french'
import { given } from '../change'
import { cleaned, plus } from '../plane'
import { PLOT, type LandPart } from './types'

/** The parts of the land, the outline of the plot first. */
export function partsOf({ settings: { ground } }: Project): LandPart[] {
  return ground ? [{ id: PLOT, kind: 'plot', outline: ground.outline }, ...ground.marks, ...ground.digs] : []
}

export const partOf = (project: Project, id: Id | null): LandPart | undefined => partsOf(project).find((part) => part.id === id)

export const isMark = (part: LandPart): part is LandMark => part.kind === 'point' || part.kind === 'line' || part.kind === 'flat'
export const isDig = (part: LandPart): part is Dig => part.kind === 'well' || part.kind === 'ramp'
export const isClosed = (part: LandPart): boolean => 'outline' in part

/** The line of a part. A point is a line with a single one. */
export const pathOf = (part: LandPart): Path => (part.kind === 'point' ? { points: [part.at] } : 'outline' in part ? part.outline : part.path)

export function withPath<T extends LandPart>(part: T, path: Path): T {
  if (part.kind === 'point') return { ...part, at: path.points[0]! }
  return 'outline' in part ? { ...part, outline: path } : { ...part, path }
}

export const shifted = <T extends LandPart>(part: T, by: Point): T => {
  const path = pathOf(part)
  return withPath(part, { ...path, points: path.points.map((at) => cleaned(plus(at, by))) })
}

const NAMES: Record<LandPart['kind'], [name: string, the: string]> = {
  plot: ['Limite du terrain', 'la limite du terrain'], point: ['Point', 'le point'], line: ['Ligne', 'la ligne'],
  flat: ['Zone plate', 'la zone plate'], well: ['Cour', 'la cour'], ramp: ['Rampe', 'la rampe'],
}

/** "Cour « Jardin bas »" */
export const partName = (part: LandPart): string => named(NAMES[part.kind][0], part)
/** "la cour « Jardin bas »" */
export const thePart = (part: LandPart): string => named(NAMES[part.kind][1], part)
const named = (noun: string, part: LandPart) => ('name' in part && part.name ? `${noun} ${quoted(part.name)}` : noun)

// ---------------------------------------------------------------- commands

const set = (field: Field, to: unknown): Command => ({ do: 'settings', field, to })

/** Keeps a part as it is now. One that the land does not have yet is added. The outline of the plot begins the land. */
export function keepPart({ settings: { ground } }: Project, part: LandPart): Command[] {
  if (part.kind === 'plot') return [ground ? set(['ground', 'outline'], part.outline) : set(['ground'], { outline: part.outline, marks: [], digs: [] })]
  if (!ground) return []
  const list = isMark(part) ? 'marks' : 'digs'
  const at = ground[list].findIndex(({ id }) => id === part.id)
  if (at >= 0 && JSON.stringify(ground[list][at]) === JSON.stringify(part)) return []
  return [set(['ground', list, at < 0 ? ground[list].length : at], part)]
}

/** Without the outline of its plot, no land is left. */
export function removePart({ settings: { ground } }: Project, part: LandPart): Command[] {
  if (!ground) return []
  if (part.kind === 'plot') return [set(['ground'], undefined)]
  const list = isMark(part) ? 'marks' : 'digs'
  return [set(['ground', list], (ground[list] as LandPart[]).filter(({ id }) => id !== part.id))]
}

/** The ground all around the building, against level 0,00. Null while it is unknown. */
export const giveGroundLevel = (height: number | null): Command[] => [set(['groundLevel'], valueOf(height))]

/** Level 0,00 above the sea. The place of the building holds it when there is one. */
export const giveZero = ({ settings: { around } }: Project, height: number | null): Command[] => [set([around ? 'around' : 'ground', 'zero'], valueOf(height))]

export const valueOf = (value: number | null): Value => (value === null ? { status: 'unknown' } : given(value))

/** A value that follows a shared one keeps to it until it gets its own. */
export const isOwn = (param: Param): param is Value => 'status' in param
