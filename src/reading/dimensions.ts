import type { Command, Id, Point, Project, Tie, WrittenDimension } from '../core/types'
import { cross, dot, gap, minus, towards } from '../edit/plane'
import { betweenOn } from '../sheets/between'
import { elementId } from './ids'
import type { Measure } from './scale'
import type { Step } from './types'
import { MEASURED, seenAt, type Source } from './values'
import { squared } from './walls'

/** What a plan shows, once it is drawn: what its figures run between. */
export interface Model {
  project: Project
  storey: Id
}

/** The figures of a sheet, kept as they are written. A total that its parts make up is compared with their sum by the core, and a figure with what it measures. */
export function dimensionSteps(source: Source, near: number, name: string, model?: Model): Step[] {
  // A total comes after its parts.
  const measures = [...source.scale.measures].sort((a, b) => a.pixels - b.pixels)
  return measures.map(({ figure, length }) => {
    const parts = partsOf(figure.ends, measures.filter((other) => other.figure !== figure), source, near)
    const between = model && tieOf(model, source, figure)
    const entry: WrittenDimension = {
      id: elementId(source.sheet, figure.id), sheet: source.sheet, value: length, at: figure.ends, seen: seenAt(source, figure.at, figure.certainty, true),
      measures: parts ? { kind: 'chain', parts: parts.map((part) => elementId(source.sheet, part.figure.id)), ...(between && { between }) }
        : { kind: 'length', label: `Cote ${figure.text} sur ${name}`, ...(between && { between }) },
    }
    return { thing: figure.id, commands: [{ do: 'add', to: 'dimensions', entry: { ...entry } } satisfies Command] }
  })
}

function tieOf({ project, storey }: Model, source: Source, { at, ends, certainty }: Measure['figure']): Tie | null {
  const { place } = source
  const [a, b] = squared(ends.map(place.metres), place.precision) as [Point, Point]
  // Beside its own direction, a figure stands anywhere.
  const isExact = ([0, 1] as const).every((axis) => a[axis] === b[axis] || [a, b].every((end) => place.written[axis].includes(end[axis])))
  const found = betweenOn(project, storey, [place.lay(a), place.lay(b)], place.precision)
  return found && { ...found, seen: seenAt(source, at, isExact ? certainty : certainty * MEASURED) }
}

/** In metres: the ends of a total and of its parts are at the same place once the figures are laid out. */
const SAME = 0.05

/** The figures of one line that follow each other from one end of a total to the other. The longest list: the finest figures. */
function partsOf(ends: readonly [Point, Point], others: readonly Measure[], { place }: Source, near: number): Measure[] | null {
  const aside = near * place.metresPerPixel
  const [a, b] = squared(ends.map(place.metres), aside) as [Point, Point]
  const total = gap(a, b)
  const direction = towards(a, b)
  const lines: Array<{ aside: number; parts: Array<{ measure: Measure; from: number; to: number }> }> = []
  for (const measure of others) {
    const [p, q] = measure.figure.ends.map((end) => {
      const from = minus(place.metres(end), a)
      return { along: dot(from, direction), aside: cross(direction, from) }
    }) as [Spot, Spot]
    const [from, to] = [Math.min(p.along, q.along), Math.max(p.along, q.along)]
    if (Math.abs(p.aside - q.aside) > aside || from < -SAME || to > total + SAME) continue
    const line = lines.find((one) => Math.abs(one.aside - p.aside) <= aside)
    if (line) line.parts.push({ measure, from, to })
    else lines.push({ aside: p.aside, parts: [{ measure, from, to }] })
  }
  let best: Measure[] | null = null
  for (const line of lines) {
    let at = 0
    const parts: Measure[] = []
    for (const { measure, from, to } of line.parts.sort((p, q) => p.from - q.from)) {
      if (Math.abs(from - at) > SAME) continue
      parts.push(measure)
      at = to
    }
    if (parts.length > 1 && Math.abs(at - total) <= SAME && parts.length > (best?.length ?? 0)) best = parts
  }
  return best
}

interface Spot {
  along: number
  aside: number
}
