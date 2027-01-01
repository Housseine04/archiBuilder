import type { Id, Project, Question } from '../../../core/types'
import { find } from '../../../core/values'
import { holderOf } from '../../../core/ends'
import { chainOf, isRow } from '../facts'
import { namedIn } from '../elements'
import { layersAsked, layersPicture } from './layers'
import { builtFigures, measuredBy } from './measured'
import { planPicture } from './plan'
import { rowPicture } from './row'
import { sectionPicture } from './section'
import { signPicture } from './signs'
import type { Picture, Size } from './types'

export type { Picture, Size } from './types'

interface Looked {
  /** The value that is looked at, or null while there is none. */
  value: number | null
  /** The building with it, or null while it is not worked out. */
  after: Project | null
}

/**
 * What the value of a question means in the building, and what moves with the one that is looked at. It is drawn at scale from the project as
 * far as its values are known, and otherwise as a sign. Null when a drawing would say nothing.
 */
export function pictureOf(project: Project, question: Question, { value, after }: Looked, size: Size): Picture | null {
  return (after ? inBuilding(project, question, after, size) : undefined) ?? (value === null ? inBuilding(project, question, null, size) : undefined)
    ?? inFigures(project, question, size) ?? signPicture(project, question, value, size) ?? inPlan(project, question, after, size) ?? null
}

function inBuilding(project: Project, question: Question, after: Project | null, size: Size): Picture | undefined {
  const layered = layersAsked(project, question)
  if (layered) return layersPicture(project, after, layered, size)
  // Figures that disagree with each other are seen better side by side, until one of the ways to follow them is looked at.
  if (after === null && chainOf(project, question)) return undefined
  const measured = measuredBy(project, question)
  if (!measured) return undefined
  const asked = new Set(namedIn(project, question))
  if (measured.isUpright) return sectionPicture(project, after, measured, asked, size)
  const holder = measured.bounds.flatMap((bound) => (bound === 'zero' || bound.kind === 'level' ? [] : find(project.elements, holderOf(bound)) ?? []))[0]
  return holder && planPicture(project, after, { storey: holder.storey, measured, asked }, size)
}

function inFigures(project: Project, question: Question, size: Size): Picture | undefined {
  const chain = chainOf(project, question)
  if (!chain) return undefined
  if (!isRow(question)) return rowPicture([{ name: 'Cote totale', figures: [chain.figure] }, { name: 'Ses parties', figures: chain.figures }], size)
  const measured = measuredBy(project, question)
  const built = measured && builtFigures(project, measured)
  return built && rowPicture([{ name: 'Sur la feuille', figures: chain.run?.figures ?? chain.figures }, { name: 'Dans la maquette', figures: built }], size)
}

/** Where the elements of a question are, when nothing else can be drawn. */
function inPlan(project: Project, question: Question, after: Project | null, size: Size): Picture | undefined {
  const named = namedIn(project, question)
  const storey: Id | undefined = named.map((id) => find(project.elements, id)?.storey)[0]
  return storey === undefined ? undefined : planPicture(project, after, { storey, asked: new Set(named) }, size)
}
