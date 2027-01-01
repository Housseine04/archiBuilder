import { list, metres, quoted } from '../../core/french'
import { contentsOf } from '../../core/shape'
import type { Field, Id, Project, Question } from '../../core/types'
import { find } from '../../core/values'
import { isUnderside } from '../../reading/heights'
import { written } from '../number'

/** A distance to a level, above or below it. */
export const isOffset = (field: Field) => field.at(-1) === 'offset'

/** From where a value of a question is measured and which way is up, when it is a distance to a level. */
export function directionOf(project: Project, { concerns }: Question): string | null {
  const levels = new Set<Id>()
  for (const { in: kind, id, field } of concerns) {
    if (!field && kind === 'elements') continue
    const isBetween = kind === 'globals' ? addLevels(project, id, levels) : kind === 'elements' && field && isOffset(field) && addLevel(project, id, String(field[0]), levels)
    if (!isBetween) return null
  }
  const names = [...levels].flatMap((id) => find(project.levels, id) ?? []).map(({ name }) => quoted(name))
  return names.length === 0 ? null : `À partir ${names.length > 1 ? 'des niveaux' : 'du niveau'} ${list(names)} : négatif en dessous, positif au-dessus.`
}

/** Whether everything that follows a shared value takes it as a distance to a level. */
function addLevels(project: Project, global: Id, levels: Set<Id>): boolean {
  const used = Object.values(project.elements).flatMap((element) => contentsOf('elements', element).values
    .flatMap(({ at, param }) => ('global' in param && param.global === global ? [{ id: element.id, at }] : [])))
  return used.every(({ id, at }) => isOffset(at) && addLevel(project, id, String(at[0]), levels))
}

function addLevel(project: Project, element: Id, end: string, levels: Set<Id>): boolean {
  const level = (find(project.elements, element) as unknown as Record<string, { level?: Id }> | undefined)?.[end]?.level
  if (level !== undefined) levels.add(level)
  return level !== undefined
}

/** Why a shared value cannot be this one: the underside of a floor or of a roof is never above its level. */
export const wrongSide = (global: Id, value: number): string | null =>
  (isUnderside(global) && value > 0 ? `C'est une hauteur sous le niveau : tapez ${written(-value, 'm')} pour ${metres(value)} en dessous.` : null)
