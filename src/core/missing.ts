import { writtenHeights } from './figures'
import type { Figures } from './figures'
import { isOpen, valueQuestion } from './found'
import { metres, quoted } from './french'
import type { Open, Option } from './open'
import { originText } from './origins'
import { solver } from './solve'
import type { Id, Project } from './types'
import { clean, find, given, groupBy, known } from './values'
import { unexplained } from './unexplained'
import { wantedValues } from './wanted'

/** Every value that the building needs and that is unknown or contradictory, with one question for values that are answered together. */
export function missingValues(project: Project, figures: Figures): Open[] {
  const solve = solver(project, figures)
  const questions = wantedValues(project).flatMap((wanted) => {
    if (!isOpen(project, wanted.value, wanted.unit)) return []
    if (wanted.value.status !== 'unknown') return [valueQuestion(project, wanted)]
    const [place] = wanted.places
    const level = place && 'in' in place && place.in === 'levels' ? elevationsFromHeights(project, figures, place.id) : undefined
    return [valueQuestion(project, { ...wanted, ...(level && level.calculated.length > 0 ? level : { calculated: solve(wanted) }) })]
  })
  return [...groupBy([...questions, ...unexplained(project)], ({ question }) => question.text).values()].flatMap((same) => (same.length === 1 ? same : same.map((open, i) => ({
    ...open, question: { ...open.question, text: `${open.question.text} (${i + 1} sur ${same.length})` },
  }))))
}

/** Elevations that follow from a written height when the level at its other end is known. Above and below it, while their order is not known. */
function elevationsFromHeights(project: Project, figures: Figures, level: Id): { calculated: Option[]; isEitherSide: boolean } {
  const candidates = new Map<number, Option & { sheets: string }>()
  let isEitherSide = false
  for (const { low, high, isOrderKnown, dimensions, choice } of writtenHeights(project, figures)) {
    if (level !== low && level !== high) continue
    const other = find(project.levels, level === low ? high : low)
    const elevation = known(other?.elevation)
    if (!other || elevation === undefined) continue
    isEitherSide ||= !isOrderKnown
    for (const [height, same] of groupBy(dimensions, (dimension) => (typeof choice === 'number' ? choice : dimension.value))) {
      for (const direction of isOrderKnown ? [level === high ? 1 : -1] : [1, -1]) {
        const value = clean(elevation + direction * height)
        candidates.set(value, {
          value, origin: { kind: 'calculated' }, writes: [{ in: 'levels', id: level, field: ['elevation'], to: given(value) }],
          label: `${metres(value)}, soit ${metres(height)} ${direction > 0 ? 'au-dessus' : 'au-dessous'} de ${quoted(other.name)}`,
          sheets: typeof choice === 'number' ? '' : `, ${originText(project, same.map(({ sheet }) => ({ kind: 'written', sheet })))}`,
        })
      }
    }
  }
  // One figure needs no comparison with the others.
  const calculated = [...candidates.values()].sort((a, b) => a.value - b.value)
    .map(({ sheets, ...option }) => (candidates.size > 1 && !isEitherSide ? { ...option, label: option.label + sheets } : option))
  return { calculated, isEitherSide }
}
