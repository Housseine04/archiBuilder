import { chainQuestion, isUneven, optionsFor, refused, rowFor, rowOf } from './chains'
import type { Row } from './chains'
import { holderOf } from './ends'
import { fromBelow, readFigures, WRITTEN_GAP } from './figures'
import type { Figures, Written } from './figures'
import { capital, list, metres } from './french'
import { lengthName } from './length-names'
import type { LengthName } from './length-names'
import { lineThrough, totalOf } from './lines'
import type { Line } from './lines'
import { lazy } from './memo'
import { asked, STAYS } from './open'
import type { Open, Option } from './open'
import { writtenOn } from './origins'
import { limitFor, measuredIn } from './precision'
import { reachBetween } from './slanted'
import type { Reach } from './slanted'
import type { Bound, Id, Project, Question, Warning } from './types'
import { clean, differ, find, groupBy } from './values'
import { withWrites } from './writes'
import type { Write } from './writes'

/** What is written, or what the architect chose, next to what the model has. */
interface Compared {
  line: Line
  model: number
  /** An answer about the model holds only while it stays the same. */
  id: Id
  expected: number
  gap: number
  limit: number
}

function compare(project: Project, { id, bounds, along, dimensions, choice }: Written): Compared | undefined {
  const line = lineThrough(project, bounds, along)
  if (!line) return undefined
  const model = totalOf(line)
  const nearest = dimensions.reduce((a, b) => (Math.abs(b.value - model) < Math.abs(a.value - model) ? b : a)).value
  const expected = typeof choice === 'number' ? choice : nearest
  return { line, model, id: `${id}@${model.toFixed(3)}`, expected, gap: clean(Math.abs(model - expected)), limit: limitFor(project, bounds, expected) }
}

const isFar = (project: Project, { id, gap, limit }: Compared) => differ(gap, 0, limit) && !Object.hasOwn(project.settled, id)

const spreadOf = ({ dimensions }: Written) => {
  const values = dimensions.map(({ value }) => value)
  return clean(Math.max(...values) - Math.min(...values))
}

const isLevel = ({ kind }: Bound) => kind === 'level'

/** "L'épaisseur écrite du mur", "La hauteur entre deux niveaux". */
const said = ({ noun, rest }: LengthName, participle = '') => `${noun === 'épaisseur' ? "L'" : 'La '}${noun}${participle} ${rest}`

/** Levels are asked about as such, and everything else as what the model shows. */
function modelName(project: Project, bounds: readonly Bound[]): { one: string; gives: string; like: string } {
  if (!bounds.every(isLevel)) return { one: 'la maquette', gives: 'donne', like: 'comme dans la maquette' }
  return { one: measuredIn(project, bounds).length > 0 ? 'les niveaux mesurés' : 'les niveaux', gives: 'donnent', like: "d'après les niveaux actuels" }
}

function lengthQuestion(project: Project, written: Written, rows: readonly Row[], isCovered: boolean): Open | undefined {
  const { id, bounds, dimensions, choice } = written
  const [spread, model, name] = [spreadOf(written), compare(project, written), lengthName(project, bounds)]
  const shown = modelName(project, bounds)
  const reach = model ? undefined : reachBetween(project, bounds, written.along)
  const figures = [...groupBy(dimensions, ({ value }) => value)].sort(([a], [b]) => a - b)

  let question: Pick<Question, 'id' | 'text' | 'difference'>
  if (isDisputed(written)) {
    question = {
      id, difference: spread,
      text: `${said(name)} est écrite avec des valeurs différentes : ${list(figures.map(([value]) => metres(value)))} (écart de ${metres(spread)}).${
        model ? ` ${capital(shown.one)} ${shown.gives} ${metres(model.model)}.` : reach ? ` ${capital(reached(reach))}.` : ''} Quelle ${name.noun} retenir ?`,
    }
  } else {
    if (!model || isCovered || !isFar(project, model)) return undefined
    question = {
      id: model.id, difference: model.gap,
      text: `${said(name, typeof choice === 'number' ? ' retenue' : ' écrite')} est de ${metres(model.expected)}, mais ${
        shown.one} ${shown.gives} ${metres(model.model)} (écart de ${metres(model.gap)}). Quelle ${name.noun} retenir ?`,
    }
  }

  const row = rowFor(rows, written)
  const ways = (option: Omit<Option, 'writes'>): Option[] => {
    if (!model) return [{ ...option, ...(reach && { label: `${option.label} : ${STAYS}` }), writes: [] }]
    // Its neighbours are written too: they keep their length.
    const isInRow = row && row.row.figures[row.index] === option.value && row.row.wrong.includes(row.index)
    return isInRow ? optionsFor(project, row.row.line, row.row.target, option) : optionsFor(project, model.line, [option.value], option)
  }
  const candidates = [
    ...(typeof choice === 'number' && !figures.some(([value]) => value === choice)
      ? ways({ value: choice, origin: { kind: 'architect' }, label: `${metres(choice)}, déjà retenu` }) : []),
    ...figures.flatMap(([value, same]) => ways({ value, ...writtenOn(project, same, value) })),
  ]
  if (model && !candidates.some(({ value }) => !differ(value, model.model, 0))) {
    candidates.push({ value: model.model, origin: { kind: 'calculated' }, label: `${metres(model.model)}, ${shown.like} : ${STAYS}`, writes: [] })
  }
  const moved = candidates.flatMap(({ writes }) => writes).flatMap((write) => ('in' in write && write.in === 'levels' ? [write.id] : []))[0]
  const problem = `Une ${name.noun} ${bounds.every(isLevel) ? 'entre deux niveaux ' : ''}doit être supérieure à zéro.`
  return asked({
    ...question, kind: 'contradiction', importance: importanceOf(project, bounds),
    concerns: [
      ...dimensions.map((dimension) => ({ in: 'dimensions' as const, id: dimension.id })),
      ...bounds.map((bound) => (bound.kind === 'level'
        ? { in: 'levels' as const, id: bound.level, ...(bound.level === moved && { field: ['elevation'] }) }
        : { in: 'elements' as const, id: holderOf(bound) })).filter((concern, i, all) => all.findIndex((one) => one.id === concern.id) === i),
    ],
  }, candidates, {
    other: (value) => (value > 0 ? ways({ value, origin: { kind: 'architect' }, label: metres(value) }) : refused(value, problem)),
    keep: { writes: [], settle: model ? [id, model.id] : [id] }, settle: [id], about: dimensions.map((dimension) => dimension.id),
  })
}

function importanceOf(project: Project, bounds: readonly Bound[]): Question['importance'] {
  if (bounds.some(isLevel)) return bounds.every(isLevel) ? 1 : 2
  const isOutside = (bound: Bound) => {
    const wall = bound.kind === 'wall' ? find(project.elements, bound.wall) : undefined
    return wall?.type === 'wall' && wall.external
  }
  const [from, to] = bounds.map((bound) => (bound.kind === 'level' ? undefined : holderOf(bound)))
  if (bounds.every(isOutside) && from !== to) return 1
  return bounds.every(({ kind }) => kind === 'opening') ? 3 : 2
}

/**
 * Everything that is written twice, or that the model does not follow. What the answer to one of the questions about `values` decides
 * is not asked for itself.
 */
export function contradictions(project: Project, figures: Figures, values: readonly Open[]): Open[] {
  const found = values.flatMap(({ alternatives = [] }) =>
    (alternatives.length > 0 ? [{ writes: alternatives[0]!, projects: lazy(() => alternatives.map((writes) => withWrites(project, writes))) }] : []))
  const isDecidedThere = (written: Written) =>
    found.some(({ writes, projects }) => writes.some((write) => canPlace(project, write, written.bounds)) && isSaidBy(projects(), written))
  const rows = figures.chains.map((chain) => rowOf(project, chain))
  const isSettled = settledFigures(project, figures)
  const chains = figures.chains.map((chain, i) => chainQuestion(project, chain, rows[i], isSettled))
  const covered = new Set(figures.chains.flatMap(({ total, run }, i) => (chains[i] && run ? [total.id, ...run.of.filter((_, k) => !rows[i]?.isThickness[k])] : [])))
  const even = figures.chains.flatMap((chain, i) => (rows[i] && !chains[i] && !isUneven(chain) ? [rows[i]] : []))
  const lengths = figures.lengths.flatMap((written) => {
    const open = lengthQuestion(project, fromBelow(project, written), even, written.dimensions.some(({ id }) => covered.has(id)))
    return open && !isDecidedThere(written) ? [open] : []
  })
  return [...lengths, ...chains.filter((open) => open !== undefined)]
}

/** The figures that the architect has already left as they are, beside what the model has now. */
function settledFigures(project: Project, { lengths }: Figures): (dimension: Id) => boolean {
  const settled = new Set(lengths.flatMap((written) => {
    const model = compare(project, written)
    return model && Object.hasOwn(project.settled, model.id) ? written.dimensions.map(({ id }) => id) : []
  }))
  return (dimension) => settled.has(dimension)
}

/** What one answer decides besides its own question. */
interface Decided {
  /** Written lengths that say the same as the figures of the question. */
  lengths: ReadonlySet<Id>
  /** Dimensions that were chosen or set aside. */
  about: readonly Id[]
  /** Totals that their parts reached before the answer. */
  totals: ReadonlySet<Id>
}

export function decidedBy(project: Project, { alternatives = [] }: Open, about: readonly Id[] = []): Decided {
  const { lengths, chains } = readFigures(project)
  const found = alternatives.map((writes) => withWrites(project, writes))
  return {
    about,
    lengths: new Set(lengths.filter((written) => found.length > 0 && isSaidBy(found, written)).map(({ id }) => id)),
    totals: new Set(chains.filter((chain) => !isUneven(chain) && chain.parts.some(({ id }) => about.includes(id))).map(({ total }) => total.id)),
  }
}

/** The answers that close what was decided, and would otherwise be asked again about what has just been built. */
export function closedBy(project: Project, { lengths, about, totals }: Decided): Project['settled'] {
  const closed: Project['settled'] = {}
  const figures = readFigures(project)
  for (const written of figures.lengths) {
    const isSaid = lengths.has(written.id)
    if (!isSaid && !written.dimensions.some(({ id }) => about.includes(id))) continue
    const model = compare(project, written)
    if (isDisputed(written)) {
      if (!isSaid) continue
      const chosen = written.dimensions.find(({ value }) => model && !differ(value, model.model, WRITTEN_GAP))
      closed[written.id] = { choice: chosen?.value ?? 'keep' }
    }
    if (model && isFar(project, model)) closed[model.id] = { choice: 'keep' }
  }
  for (const chain of figures.chains) {
    if (totals.has(chain.total.id) && isUneven(chain)) closed[chain.id] = { choice: 'keep' }
  }
  return closed
}

/** Whether a change can move one of these places. What many elements share can move any of them. */
const canPlace = (project: Project, write: Write, bounds: readonly Bound[]) =>
  'in' in write && (write.in !== 'elements' || bounds.some((bound) => {
    if (bound.kind === 'level') return false
    const holder = find(project.elements, holderOf(bound))
    return holder?.id === write.id || (holder?.type === 'opening' && holder.wall === write.id)
  }))

/** Whether every figure written about a length is what one of these buildings has. */
const isSaidBy = (projects: readonly Project[], { bounds, along, dimensions, choice }: Written) => {
  const figures = typeof choice === 'number' ? [choice] : dimensions.map(({ value }) => value)
  const models = projects.flatMap((project) => lineThrough(project, bounds, along) ?? []).map(totalOf)
  return figures.every((figure) => models.some((model) => !differ(model, figure, WRITTEN_GAP)))
}

/** Written with several figures, and nothing chosen yet. */
const isDisputed = (written: Written) => written.choice === undefined && differ(spreadOf(written), 0, WRITTEN_GAP)

/** "la maquette donne de 3,79 m à 3,87 m, car ces murs sont de biais". */
const reached = ({ least, most }: Reach) => {
  const [from, to] = [least, most].map((length) => metres(Math.round(length * 100) / 100))
  return `la maquette donne ${from === to ? from : `de ${from} à ${to}`}, car ces murs sont de biais`
}

/**
 * What is written between walls that are not parallel, and that the model has nowhere between them. Which of them should move, and where the
 * figure was measured, is not known: nothing is offered.
 */
export function slantedLengths(project: Project): Warning[] {
  return readFigures(project).lengths.flatMap((written) => {
    const { bounds, along, dimensions, choice, id } = written
    if (choice === 'keep' || isDisputed(written) || compare(project, written)) return []
    const reach = reachBetween(project, bounds, along)
    if (!reach) return []
    const away = (figure: number) => Math.max(0, reach.least - figure, figure - reach.most)
    const expected = choice ?? dimensions.reduce((a, b) => (away(b.value) < away(a.value) ? b : a)).value
    if (!differ(away(expected), 0, limitFor(project, bounds, expected))) return []
    return [{
      id: `slanted:${id}`, text: `${said(lengthName(project, bounds), typeof choice === 'number' ? ' retenue' : ' écrite')} est de ${metres(expected)}, mais ${reached(reach)} : à vérifier.`,
      concerns: [...new Set(bounds.flatMap((bound) => (bound.kind === 'level' ? [] : [holderOf(bound)])))],
    }]
  })
}

/** What was measured on a sheet and stays within the limit, but is far enough from what is written to be checked. */
export function uncertainLengths(project: Project): Warning[] {
  return readFigures(project).lengths.flatMap((one) => {
    const written = fromBelow(project, one)
    const model = compare(project, written)
    if (!model || !measuredIn(project, written.bounds).some(({ status }) => status === 'proposed')) return []
    if (!differ(model.gap, 0, project.settings.tolerance.uncertain) || differ(model.gap, 0, model.limit)) return []
    const ids = written.bounds.map((bound) => (bound.kind === 'level' ? bound.level : holderOf(bound)))
    return [{
      id: written.bounds.every(isLevel) ? `uncertain:${ids.join(':')}` : `uncertain:${written.id}`,
      text: `${said(lengthName(project, written.bounds))} est écrite ${metres(model.expected)} et mesurée ${metres(model.model)} : à vérifier.`,
      concerns: [...new Set(ids)],
    }]
  })
}
