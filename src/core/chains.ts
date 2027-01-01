import { WRITTEN_GAP } from './figures'
import type { Chain, Written } from './figures'
import { entryName, metres } from './french'
import { hash } from './hash'
import { areFacesOfOne } from './layers'
import { lineThrough, totalOf, waysTo } from './lines'
import type { Line } from './lines'
import { asked, STAYS } from './open'
import type { Open, Option } from './open'
import { writtenOn } from './origins'
import { limitFor } from './precision'
import type { Id, Project } from './types'
import { clean, differ } from './values'

/** Figures that follow each other, next to what they are in the model. */
export interface Row {
  line: Line
  figures: readonly number[]
  /** The written dimension of each one. */
  of: readonly Id[]
  /** The lengths to build. Those that already agree with their figure, as exactly as it can be known, stay as they are. */
  target: readonly number[]
  /** Those that do not agree. */
  wrong: readonly number[]
  /** A thickness belongs to a composition, and cannot take a difference. */
  isThickness: readonly boolean[]
}

export function rowOf(project: Project, { run }: Chain): Row | undefined {
  const line = run && lineThrough(project, run.bounds, run.along)
  if (!line) return undefined
  const { figures, of } = run
  const isThickness = figures.map((_, i) => areFacesOfOne(project, run.bounds[i]!, run.bounds[i + 1]!))
  const agrees = figures.map((figure, i) => !differ(line.lengths[i]!, figure, limitFor(project, run.bounds.slice(i, i + 2), figure)))
  return {
    line, figures, of, isThickness,
    target: figures.map((figure, i) => (agrees[i] || isThickness[i] ? line.lengths[i]! : figure)),
    wrong: figures.flatMap((_, i) => (agrees[i] || isThickness[i] ? [] : [i])),
  }
}

/** A total that its parts do not reach. */
export const isUneven = ({ sum, figure }: Chain) => differ(sum, figure, WRITTEN_GAP)

/** What is asked about a whole row of figures: a total that its parts do not reach, or several figures that the model does not follow. */
export function chainQuestion(project: Project, chain: Chain, row: Row | undefined, isSettled: (dimension: Id) => boolean): Open | undefined {
  if (Object.hasOwn(project.settled, chain.id)) return undefined
  return isUneven(chain) ? totalQuestion(project, chain, row) : row && rowQuestion(project, chain, row, isSettled)
}

const NOT_A_LENGTH = 'Une cote doit être supérieure à zéro.'

function totalQuestion(project: Project, chain: Chain, row: Row | undefined): Open {
  const { id, total, parts, figure, figures, sum } = chain
  const difference = clean(Math.abs(sum - figure))
  const written = { value: figure, ...writtenOn(project, [total], figure) }
  const calculated = { value: sum, origin: { kind: 'calculated' }, label: `${metres(sum)}, somme des parties` } as const
  const waysFor = (option: Omit<Option, 'writes'>) => (row ? totalWays(project, row, option) : [{ ...option, writes: [] }])
  return asked({
    id, kind: 'contradiction', importance: parts.every((part) => part.measures.kind === 'levels') ? 1 : 2, difference,
    text: `Sur ${entryName(project, 'sheets', total.sheet)}, la cote totale est de ${metres(figure)}, mais ses parties font ${metres(sum)} (${figures.map(metres).join(' + ')}), soit un écart de ${metres(difference)}. Quelle valeur retenir ?`,
    concerns: [total, ...parts].map((dimension) => ({ in: 'dimensions', id: dimension.id })),
  }, [...waysFor(written), ...(row ? optionsFor(project, row.line, asWritten(row), calculated) : [{ ...calculated, writes: [] }])], {
    other: (value) => (value > 0 ? waysFor({ value, origin: { kind: 'architect' }, label: metres(value) }) : refused(value, NOT_A_LENGTH)),
    // Written figures stay as they were read: the choice is remembered beside them.
    keep: { writes: [], settle: [id] }, settle: [id], about: aboutOf(chain),
  })
}

/** The figures themselves, when it is decided to follow them. What is already within 1 cm stays where it is. */
const asWritten = ({ line, figures, isThickness }: Row) =>
  figures.map((figure, i) => (isThickness[i] || !differ(line.lengths[i]!, figure, WRITTEN_GAP) ? line.lengths[i]! : figure))

const sumOf = (lengths: readonly number[]) => clean(lengths.reduce((sum, length) => sum + length, 0))

/** The total holds, and one of its parts takes the difference. */
function totalWays(project: Project, row: Row, option: Omit<Option, 'writes'>): Option[] {
  const { line, figures, isThickness } = row
  const lengths = asWritten(row)
  const missing = clean(option.value - sumOf(lengths))
  if (missing === 0) return optionsFor(project, line, lengths, option)
  const ways = lengths.flatMap((length, i) => {
    const now = clean(length + missing)
    if (isThickness[i] || now <= 0) return []
    const figure = clean(figures[i]! + option.value - sumOf(figures))
    return optionsFor(project, line, lengths.with(i, now), { ...option, label: `${option.label}, avec ${metres(figure)} au lieu de ${metres(figures[i]!)}` })
  })
  const possible = ways.filter(({ problem }) => problem === undefined)
  return (possible.length > 0 ? possible : ways.slice(0, 1)).sort((a, b) => (a.moves?.length ?? 0) - (b.moves?.length ?? 0))
}

function rowQuestion(project: Project, chain: Chain, row: Row, isSettled: (dimension: Id) => boolean): Open | undefined {
  const { line, figures, of } = row
  const asking = row.wrong.filter((i) => !isSettled(of[i]!))
  const id = `${chain.id}@${hash(line.lengths.map((length) => length.toFixed(3)).join(';'))}`
  // A single figure is asked for itself, with the place of its neighbours.
  if (asking.length < 2 || Object.hasOwn(project.settled, id)) return undefined
  const gaps = asking.map((i) => Math.abs(line.lengths[i]! - figures[i]!))
  const details = asking.map((i) => `${metres(figures[i]!)} sur la feuille et ${metres(line.lengths[i]!)} dans la maquette`)
  const { origin } = writtenOn(project, [chain.total], chain.figure)
  return asked({
    id, kind: 'contradiction', importance: line.axis === 'up' ? 1 : 2, difference: clean(Math.max(...gaps)),
    text: `Sur ${entryName(project, 'sheets', chain.total.sheet)}, des cotes qui se suivent ne correspondent pas à la maquette : ${details.join(' ; ')}. Faut-il suivre les cotes ?`,
    concerns: asking.map((i) => ({ in: 'dimensions', id: of[i]! })),
  }, [
    ...optionsFor(project, line, asWritten(row), { value: sumOf(asWritten(row)), origin, label: 'Suivre les cotes' }),
    { value: totalOf(line), origin: { kind: 'calculated' }, label: `Garder la maquette : ${STAYS}`, writes: [] },
  ], {
    other: (value) => (value > 0 ? totalWays(project, row, { value, origin: { kind: 'architect' }, label: metres(value) }) : refused(value, NOT_A_LENGTH)),
    keep: { writes: [], settle: [id] }, settle: [id], about: aboutOf(chain),
  })
}

const aboutOf = ({ total, parts, run }: Chain): Id[] => [total.id, ...parts.map(({ id }) => id), ...(run?.of ?? [])]

export const refused = (value: number, problem: string): Option[] => [{ value, origin: { kind: 'architect' }, label: metres(value), writes: [], problem }]

/** What each way to build these lengths does, told after the label. */
export function optionsFor(project: Project, line: Line, lengths: readonly number[], option: Omit<Option, 'writes'>): Option[] {
  const ways = waysTo(project, line, lengths)
  if ('problem' in ways) return [{ ...option, label: `${option.label} (impossible : ${ways.problem})`, writes: [], problem: `Cette valeur est impossible : ${ways.problem}.` }]
  return ways.map(({ writes, text, moves }) => ({ ...option, label: `${option.label} : ${text || STAYS}`, moves, writes }))
}

/** The row in which a length is written, with its place there. */
export const rowFor = (rows: readonly Row[], { dimensions }: Written): { row: Row; index: number } | undefined => {
  for (const row of rows) {
    const index = row.of.findIndex((id) => dimensions.some((dimension) => dimension.id === id))
    if (index >= 0 && !row.isThickness[index]) return { row, index }
  }
  return undefined
}
