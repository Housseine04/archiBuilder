import type { Height, LandHeight, LandMark, Param, Project } from '../../core/types'
import { clean, find, heightOf, known, resolve } from '../../core/values'
import type { Entry } from '../types'
import { valueOf } from './parts'
import type { LandPart } from './types'

type Field = 'height' | 'end' | 'bottom' | 'from' | 'to' | 'width'

const LABELS: Record<Field, string> = { height: 'Hauteur', end: "Hauteur à l'autre bout", bottom: 'Fond', from: 'Départ', to: 'Arrivée', width: 'Largeur' }

/** A height against level 0,00, or against its own level while that one is unknown. Undefined while it is unknown itself. */
export const figureOfHeight = (project: Project, { level, offset }: Height): number | undefined =>
  heightOf(project, { level, ...(offset && { offset }) }) ?? (offset && resolve(project, offset))

/** The same height written again: the level stays, and how far it is from it follows. */
export function heightAt(project: Project, { level }: Height, value: number | null): Height {
  const elevation = known(find(project.levels, level)?.elevation) ?? 0
  return { level, offset: valueOf(value === null ? null : value - elevation) }
}

const entry = (field: Field, value: number | undefined): Entry => ({ field, label: LABELS[field], unit: 'm', value: value ?? null })

/** The figures of a part that can be typed beside it. */
export function figuresOf(project: Project, part: LandPart): Entry[] {
  const param = (value: Param) => resolve(project, value)
  switch (part.kind) {
    case 'plot': return []
    case 'point': case 'flat': return [entry('height', known(part.height.value))]
    case 'line': return [{ ...entry('height', known(part.height.value)), ...(part.end && { label: 'Hauteur au départ' }) }, ...(part.end ? [entry('end', known(part.end.value))] : [])]
    case 'well': return [entry('bottom', figureOfHeight(project, part.bottom))]
    case 'ramp': return [entry('width', param(part.width)), entry('from', figureOfHeight(project, part.from)), entry('to', figureOfHeight(project, part.to))]
  }
}

/** A part with another figure, or with one that is unknown again. */
export function withFigure(project: Project, part: LandPart, field: string, value: number | null): LandPart {
  const measured = (height: LandHeight): LandHeight => ({ ...height, value: valueOf(value) })
  if (field === 'height' && 'height' in part) return { ...part, height: measured(part.height) } as LandMark
  if (field === 'end' && part.kind === 'line' && part.end) return { ...part, end: measured(part.end) }
  if (field === 'bottom' && part.kind === 'well') return { ...part, bottom: heightAt(project, part.bottom, value) }
  if (part.kind !== 'ramp') return part
  if (field === 'width') return { ...part, width: valueOf(value) }
  return field === 'from' || field === 'to' ? { ...part, [field]: heightAt(project, part[field], value) } : part
}

/**
 * A mark whose heights are counted from elsewhere. With the altitude of level 0,00 its figures are written again, so that the land stays
 * where it is. Without it they stay as typed.
 */
export function countedFrom<T extends LandMark>(mark: T, above: LandHeight['above'], zero?: number): T {
  const counted = (height: LandHeight): LandHeight => {
    const value = known(height.value)
    if (height.above === above || zero === undefined || value === undefined) return { ...height, above }
    return { above, value: valueOf(clean(above === 'sea' ? value + zero : value - zero)) }
  }
  return { ...mark, height: counted(mark.height), ...(mark.kind === 'line' && mark.end && { end: counted(mark.end) }) }
}
