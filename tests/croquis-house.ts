import type { CroquisChoices, Project } from '../src/core/types'
import { drawCroquis, subjectOf, tracesOf, type Croquis, type Neighbour, type Subject } from '../src/croquis'
import type { CroquisId } from '../src/core/types'
import { createDigger } from '../src/ground'
import { createShaper } from '../src/shapes'

/** Test helpers: what an architect reads on a croquis. */

const shaper = await createShaper()
const dig = await createDigger()

export function subject(project: Project, neighbours: readonly Neighbour[] = []): Subject {
  shaper.update(project)
  return subjectOf(project, new Map(shaper.all()), dig, neighbours)
}

export const withChoices = (project: Project, croquis: CroquisChoices): Project => ({ ...project, settings: { ...project.settings, croquis } })

export const croquisOf = (project: Project, id: CroquisId): Croquis => drawCroquis(subject(project), id)

export const textsOf = ({ notes }: Croquis) => notes.map(({ text }) => text)

/** Every stroke as a word, to compare two drawings of the same thing. */
export const strokesOf = (croquis: Croquis) => tracesOf(croquis).map((trace) => JSON.stringify(trace))
