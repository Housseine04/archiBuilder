import type { Project, Question } from '../../core/types'
import { find } from '../../core/values'
import { sourcesOfAll, type Source } from '../../sheets/notes'
import { partsOf } from './label'

/** Where on the sheets of the architect a question can be looked up: what the project took there, and then what was only found for the answer. */
export function sourcesFor(project: Project, { concerns, candidates }: Question): Source[] {
  const sources = sourcesOfAll(project, concerns)
  for (const { label, origin } of candidates) {
    if (!('sheet' in origin)) continue
    const { sheet, at = null } = origin
    const isShown = sources.some((one) => one.sheet === sheet && (at === null || String(one.at) === String(at)))
    if (!isShown) sources.push({ sheet, at, text: partsOf(label).head })
  }
  return sources.filter(({ sheet }) => find(project.sheets, sheet))
}
