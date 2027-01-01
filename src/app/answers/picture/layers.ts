import { decimal } from '../../../core/french'
import type { Assembly, Id, Project, Question } from '../../../core/types'
import { find, resolve } from '../../../core/values'
import { bandsOf } from '../../panels/layers-picture'
import { PAPER } from '../constants'
import { lengthOf } from '../facts'
import { pathOf } from './frame'
import { blank, type Dim, type Picture, type Size } from './types'

/** The composition that a question is about, with the layer that it names. */
interface Layered {
  assembly: Id
  layer?: number
}

/** Undefined when what it asks is not the thickness or the role of a layer. */
export function layersAsked(project: Project, question: Question): Layered | undefined {
  const [first] = question.concerns
  if (first?.in === 'assemblies') return { assembly: first.id, layer: Number(first.field?.[1]) }
  if (first?.in === 'globals') {
    for (const { id, layers } of Object.values(project.assemblies)) {
      const layer = layers.findIndex(({ thickness }) => 'global' in thickness && thickness.global === first.id)
      if (layer !== -1) return { assembly: id, layer }
    }
  }
  const [from, to] = lengthOf(project, question)?.bounds ?? []
  const element = from?.kind === 'wall' && to?.kind === 'wall' && from.wall === to.wall && !from.end && !to.end ? find(project.elements, from.wall)
    : from && to && 'element' in from && 'element' in to && from.element === to.element && from.kind !== 'point' ? find(project.elements, from.element) : undefined
  return element && 'assembly' in element ? { assembly: element.assembly } : undefined
}

/** The layers of a wall or of a floor, cut through at their scale. The one that is asked about, or that changes, stands out. */
export function layersPicture(before: Project, after: Project | null, { assembly: id, layer }: Layered, size: Size): Picture | undefined {
  const [was, is] = [find(before.assemblies, id), find((after ?? before).assemblies, id)]
  if (!was || !is) return undefined
  const [old, now] = [thicknesses(before, was), thicknesses(after ?? before, is)]
  const changed = now.findIndex((one, i) => one !== old[i])
  const shown = changed === -1 ? layer : changed
  const [left, right, top, low] = [PAPER.label, size.width - PAPER.label, PAPER.label + 4, size.height - 2 * PAPER.dim]
  const bands = bandsOf(now, right - left)
  const picture = blank(size)
  let at = left
  is.layers.forEach(({ name, role }, i) => {
    const [from, to] = [at, (at += bands[i]!)]
    const ring = pathOf([[from, top], [to, top], [to, low], [from, low]], true)
    if (i === shown) picture[changed === -1 ? 'asked' : 'now'] += ring
    else if (role === 'structure') picture.still += ring
    else picture.lines += ring
    const text = now[i] === undefined ? '?' : decimal(now[i])
    if (i === shown || to - from > text.length * 8 + 8) picture.dims.push({ from: [from, low + PAPER.dim], to: [to, low + PAPER.dim], text, feet: [], isQuiet: i !== shown } satisfies Dim)
    if (to - from > name.length * 6.6 + 8) picture.names.push({ at: [(from + to) / 2, (top + low) / 2 + 4], text: name, anchor: 'middle', tone: (i === shown ? changed !== -1 : role === 'structure') ? 'light' : 'quiet' })
  })
  return picture
}

const thicknesses = (project: Project, { layers }: Assembly) => layers.map(({ thickness }) => resolve(project, thickness))
