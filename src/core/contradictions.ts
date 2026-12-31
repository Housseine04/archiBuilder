import { entryName, list, metres, quoted } from './french'
import { hash } from './hash'
import type { Open, Outcome } from './questions'
import type { Id, Project, Question, Value, Warning, WrittenDimension } from './types'
import { byId, clean, differ, find, known } from './values'

/** Two written values that differ by more than this always raise a question. */
const WRITTEN_GAP = 0.01

type Candidate = Question['candidates'][number]

/** Everything written about the height between two levels. */
export interface WrittenHeight {
  /** Changes when a written value changes, so that an answer holds only for what was asked. */
  id: Id
  low: Id
  high: Id
  /** Whether the project tells which level is above the other. The dimension itself does not say it. */
  isOrderKnown: boolean
  dimensions: WrittenDimension[]
  /** The height the architect chose, or 'keep', when the written values were contradictory. */
  choice: number | 'keep' | undefined
}

const levelName = (project: Project, id: Id) => quoted(find(project.levels, id)?.name ?? id)

const elevationOf = (project: Project, level: Id) => known(find(project.levels, level)?.elevation)

/** Only the values count: the same height read once more changes nothing. */
const fingerprint = (values: number[]) => hash([...values].sort((a, b) => a - b).join(';'))

/** Whether a level is above another one, from the elevations, the storeys, or what is built between them. */
function isAbove(project: Project, level: Id, other: Id): boolean | undefined {
  const [a, b] = [elevationOf(project, level), elevationOf(project, other)]
  if (a !== undefined && b !== undefined && a !== b) return a > b
  const orderOf = (id: Id) => Object.values(project.storeys).find((storey) => storey.level === id)?.order
  const [first, second] = [orderOf(level), orderOf(other)]
  if (first !== undefined && second !== undefined && first !== second) return first > second
  const isBuilt = (from: Id, to: Id) => Object.values(project.elements).some((element) => {
    if (element.type === 'stair') return element.from.level === from && element.to.level === to
    return 'base' in element && 'top' in element && element.base.level === from && element.top.level === to
  })
  const [up, down] = [isBuilt(other, level), isBuilt(level, other)]
  return up === down ? undefined : up
}

export function writtenHeights(project: Project): WrittenHeight[] {
  const pairs = new Map<string, { from: Id; to: Id; dimensions: WrittenDimension[] }>()
  for (const dimension of Object.values(project.dimensions).sort(byId)) {
    if (dimension.measures.kind !== 'levels') continue
    const { from, to } = dimension.measures
    const key = [from, to].sort().join(':')
    const pair = pairs.get(key) ?? { from, to, dimensions: [] }
    pair.dimensions.push(dimension)
    pairs.set(key, pair)
  }
  return [...pairs].map(([key, { from, to, dimensions }]) => {
    const id = `height:${key}#${fingerprint([...new Set(dimensions.map(({ value }) => value))])}`
    const isFromAbove = isAbove(project, from, to)
    const [low, high] = isFromAbove ? [to, from] : [from, to]
    return { id, low, high, isOrderKnown: isFromAbove !== undefined, dimensions, choice: find(project.settled, id)?.choice }
  })
}

function written(project: Project, dimensions: WrittenDimension[]): Candidate[] {
  const candidates = new Map<number, Candidate>()
  for (const { value, sheet } of dimensions) {
    if (candidates.has(value)) continue
    const label = `${metres(value)}, écrit sur ${entryName(project, 'sheets', sheet)}`
    candidates.set(value, { value, origin: { kind: 'written', sheet }, label })
  }
  return [...candidates.values()].sort((a, b) => a.value - b.value)
}

/** Compares what is written, or what the architect chose, with the levels of the model. */
function compare(project: Project, { id, low, high, dimensions, choice }: WrittenHeight) {
  const [bottom, top] = [elevationOf(project, low), elevationOf(project, high)]
  if (bottom === undefined || top === undefined) return undefined
  const model = clean(top - bottom)
  const nearest = dimensions.reduce((a, b) => (Math.abs(b.value - model) < Math.abs(a.value - model) ? b : a)).value
  const expected = typeof choice === 'number' ? choice : nearest
  const { length, ratio } = project.settings.tolerance
  const measured = [low, high].map((level) => find(project.levels, level)?.elevation).filter(isMeasured)
  return {
    model,
    /** An answer about the model holds only while the levels stay the same. */
    id: `${id}@${model.toFixed(3)}`,
    expected,
    gap: clean(Math.abs(model - expected)),
    limit: measured.length > 0 ? Math.max(length, ratio * expected) : WRITTEN_GAP,
    measured,
    // The level nearest to 0.00 stays in place and the other one moves.
    correct: (height: number) => (Math.abs(bottom) > Math.abs(top)
      ? { id: low, value: clean(top - height) }
      : { id: high, value: clean(bottom + height) }),
  }
}

const isMeasured = (value: Value | undefined) =>
  value !== undefined && value.status !== 'unknown' && value.origin.kind === 'measured'

const betweenLevels = (project: Project, { low, high }: WrittenHeight) =>
  `entre ${levelName(project, low)} et ${levelName(project, high)}`

function heightQuestion(project: Project, height: WrittenHeight): Open | undefined {
  const { id, low, high, dimensions, choice } = height
  const values = dimensions.map((dimension) => dimension.value)
  const spread = Math.max(...values) - Math.min(...values)
  const model = compare(project, height)
  const between = betweenLevels(project, height)

  let question: Pick<Question, 'id' | 'text' | 'difference'>
  if (choice === undefined && differ(spread, 0, WRITTEN_GAP)) {
    const figures = list(written(project, dimensions).map((candidate) => metres(candidate.value)))
    const levels = model ? ` Les niveaux donnent ${metres(model.model)}.` : ''
    question = {
      id,
      difference: clean(spread),
      text: `La hauteur ${between} est écrite avec des valeurs différentes : ${figures} (écart de ${metres(spread)}).${levels} Quelle hauteur retenir ?`,
    }
  } else {
    if (!model || Object.hasOwn(project.settled, model.id) || !differ(model.gap, 0, model.limit)) return undefined
    const source = typeof choice === 'number' ? 'retenue' : 'écrite'
    const levels = model.measured.length > 0 ? 'les niveaux mesurés' : 'les niveaux'
    question = {
      id: model.id,
      difference: model.gap,
      text: `La hauteur ${source} ${between} est de ${metres(model.expected)}, mais ${levels} donnent ${metres(model.model)} (écart de ${metres(model.gap)}). Quelle hauteur retenir ?`,
    }
  }

  const candidates = written(project, dimensions)
  if (typeof choice === 'number' && !values.includes(choice)) {
    candidates.unshift({ value: choice, origin: { kind: 'architect' }, label: `${metres(choice)}, déjà retenu` })
  }
  if (model) {
    candidates.push({ value: model.model, origin: { kind: 'calculated' }, label: `${metres(model.model)}, d'après les niveaux actuels` })
  }
  const moved = model?.correct(model.expected).id
  return {
    question: {
      ...question,
      kind: 'contradiction',
      importance: 1,
      candidates,
      concerns: [
        ...dimensions.map((dimension) => ({ in: 'dimensions' as const, id: dimension.id })),
        ...[low, high].map((level) => ({ in: 'levels' as const, id: level, ...(level === moved && { field: ['elevation'] }) })),
      ],
    },
    answer(value): Outcome {
      if (value === 'keep') return { writes: [], settle: model ? [id, model.id] : [id] }
      if (value <= 0) return { refused: 'Une hauteur entre deux niveaux doit être supérieure à zéro.' }
      if (!model || value === model.model) return { writes: [], settle: [id] }
      return { writes: [{ in: 'levels', field: ['elevation'], ...model.correct(value) }], settle: [id] }
    },
  }
}

/** Measured levels that stay within the limit but are far enough from the written height to be checked. */
export function uncertainHeights(project: Project): Warning[] {
  return writtenHeights(project).flatMap((height) => {
    const model = compare(project, height)
    if (!model?.measured.some((value) => value?.status === 'proposed')) return []
    if (!differ(model.gap, 0, project.settings.tolerance.uncertain) || differ(model.gap, 0, model.limit)) return []
    return [{
      id: `uncertain:${height.low}:${height.high}`,
      text: `La hauteur ${betweenLevels(project, height)} est écrite ${metres(model.expected)} et mesurée ${metres(model.model)} : à vérifier.`,
      concerns: [height.low, height.high],
    }]
  })
}

function chainQuestion(project: Project, total: WrittenDimension): Open | undefined {
  if (total.measures.kind !== 'chain') return undefined
  const parts = total.measures.parts.flatMap((part) => find(project.dimensions, part) ?? [])
  const sum = clean(parts.reduce((length, part) => length + part.value, 0))
  const id = `chain:${total.id}#${total.value}:${fingerprint(parts.map(({ value }) => value))}`
  if (!differ(sum, total.value, WRITTEN_GAP) || Object.hasOwn(project.settled, id)) return undefined
  const difference = clean(Math.abs(sum - total.value))
  const details = parts.map((part) => metres(part.value)).join(' + ')
  return {
    question: {
      id,
      kind: 'contradiction',
      importance: parts.every((part) => part.measures.kind === 'levels') ? 1 : 2,
      text: `Sur ${entryName(project, 'sheets', total.sheet)}, la cote totale est de ${metres(total.value)}, mais ses parties font ${metres(sum)} (${details}), soit un écart de ${metres(difference)}. Quelle valeur retenir ?`,
      candidates: [
        ...written(project, [total]),
        { value: sum, origin: { kind: 'calculated' }, label: `${metres(sum)}, somme des parties` },
      ],
      difference,
      concerns: [total, ...parts].map((dimension) => ({ in: 'dimensions', id: dimension.id })),
    },
    // Written figures stay as they were read: the choice is remembered beside them.
    answer: (value) => (value !== 'keep' && value <= 0
      ? { refused: 'Une cote doit être supérieure à zéro.' }
      : { writes: [], settle: [id] }),
  }
}

export function contradictions(project: Project): Open[] {
  const heights = writtenHeights(project).map((height) => heightQuestion(project, height))
  const chains = Object.values(project.dimensions).map((dimension) => chainQuestion(project, dimension))
  return [...heights, ...chains].filter((open) => open !== undefined)
}
