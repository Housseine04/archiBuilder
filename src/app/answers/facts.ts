import { fromBelow, readFigures, type Chain, type Written } from '../../core/figures'
import { figuresOf } from '../../core/found'
import { capital, elementName, entryName, metres, quoted } from '../../core/french'
import { lengthName } from '../../core/length-names'
import { memo } from '../../core/memo'
import { RULES, SETTINGS } from '../../core/needed'
import type { Id, Project, Question } from '../../core/types'
import { find } from '../../core/values'
import { wantedValues } from '../../core/wanted'

interface Facts {
  /** How each value is called, by the identifier of its question. */
  names: ReadonlyMap<Id, string>
  lengths: readonly Written[]
  chains: readonly Chain[]
}

const kept = memo<Project, Facts>()

/** Read once for each state of the project: a list of questions asks for it again and again. */
const factsOf = (project: Project): Facts => kept(project, [], () => ({
  names: new Map(wantedValues(project).map(({ id, value, words }) => [id + figuresOf(value), words.name])), ...readFigures(project),
}))

/** The written lengths that a question is about, from one place to the other. */
export const lengthOf = (project: Project, { id }: Question): Written | undefined => {
  const written = factsOf(project).lengths.find((one) => id === one.id || id.startsWith(`${one.id}@`))
  return written && fromBelow(project, written)
}

/** The row of figures that a question is about. */
export const chainOf = (project: Project, { id }: Question): Chain | undefined =>
  factsOf(project).chains.find((one) => id === one.id || id.startsWith(`${one.id}@`))

/** Whether it asks to follow a whole row of figures, and not which total is right. */
export const isRow = ({ id }: Question) => id.startsWith('chain:') && id.includes('@')

/** "Largeur de la porte « P0 »": what a question is about, short enough for a list. */
export function titleOf(project: Project, question: Question): string {
  const name = nameOf(project, question)
  if (!name) return question.text
  const [twin = ''] = / \(\d+ sur \d+\)$/.exec(question.text) ?? []
  // A common value has a name of its own, which needs no guillemets when it stands alone.
  return capital(name.replace(/^(la |le |les |l')/, '').replace(/^« ([^«»]*) »$/, '$1')) + twin
}

function nameOf(project: Project, question: Question): string | undefined {
  const { id, kind, setting, concerns: [first] } = question
  const known = factsOf(project).names.get(id)
  if (known) return known
  const length = lengthOf(project, question)
  if (length) {
    const { noun, rest } = lengthName(project, length.bounds)
    return `${noun} ${rest}`
  }
  const chain = chainOf(project, question)
  if (chain) return isRow(question) ? `cotes qui se suivent, sur ${entryName(project, 'sheets', chain.total.sheet)}` : `cote totale de ${metres(chain.total.value)}`
  if (setting && Object.hasOwn(RULES, setting[0]!)) return RULES[setting[0] as keyof typeof RULES].name
  if (setting && Object.hasOwn(SETTINGS, setting[0]!)) return SETTINGS[setting[0] as keyof typeof SETTINGS].name
  const element = first?.in === 'elements' ? find(project.elements, first.id) : undefined
  if (kind === 'area') return `surfaces écrites${element ? ` de l'étage ${quoted(find(project.storeys, element.storey)?.name ?? '')}` : ''}`
  if (kind === 'drawing' && element) return `étendue : ${elementName(project, element)}`
  if (kind === 'choice' && first?.in === 'assemblies') {
    const assembly = find(project.assemblies, first.id)
    return assembly && `rôle de la couche ${quoted(assembly.layers[Number(first.field?.[1])]?.name ?? '')}, ${quoted(assembly.name)}`
  }
  return undefined
}
