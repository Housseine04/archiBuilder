import { distance, measure } from '../../core/french'
import { STAYS } from '../../core/open'
import type { Project, Question } from '../../core/types'
import { find, groupBy } from '../../core/values'
import { partsOf } from './label'

/** A value that was found, set out as a card. */
export interface Card {
  value: number
  head: string
  from: string
  /** What the model shows meanwhile. */
  isShown: boolean
  sheets: string[]
}

/** Each value once, whatever the number of ways to build it. To follow a row of figures and to leave it have the same total. */
export function cardsOf({ candidates }: Question): Card[] {
  return [...groupBy(candidates, ({ label }) => partsOf(label).head).values()].map((same) => {
    const [{ value, label }] = same as [Question['candidates'][number]]
    const { head, from, does } = partsOf(label)
    const sheets = same.flatMap(({ origin }) => ('sheet' in origin ? [origin.sheet] : []))
    return { value, head, from, isShown: does === STAYS, sheets: [...new Set(sheets)] }
  })
}

/** How far apart two figures are, as one says it: "7 cm", "15°", "1". */
export const gapText = (gap: number, unit: Question['unit']) => (unit === undefined || unit === 'm' ? distance(gap) : measure(gap, unit))

/** Whether a figure can be typed. A row of figures is followed or not, as a whole. */
export const takesFigure = ({ kind, id }: Question) => (kind === 'missing' || kind === 'contradiction') && !(id.startsWith('chain:') && id.includes('@'))

/** What is said of a question in a list, under its name. */
export function summaryOf(question: Question): string {
  const { kind, candidates, concerns } = question
  if (kind === 'area') return `${concerns.length} ${concerns.length > 1 ? 'pièces' : 'pièce'} à comparer`
  if (kind === 'drawing') return 'à dessiner'
  if (kind === 'choice') return 'à choisir'
  const heads = cardsOf(question).map(({ head }) => head)
  return heads.length === 0 ? 'à donner' : heads.length > 3 ? `${heads.length} possibilités` : heads.join(' ou ')
}

/** What the last figure that was typed is offered again for: the same value of another element. */
export function kindOfValue(project: Project, { concerns: [first], setting, unit = 'm' }: Question): string {
  const element = first?.in === 'elements' ? find(project.elements, first.id) : undefined
  const kind = element?.type === 'opening' ? element.kind : element?.type ?? first?.in ?? 'setting'
  return [kind, ...(first?.field ?? setting ?? []).filter((key) => typeof key === 'string'), unit].join('.')
}
