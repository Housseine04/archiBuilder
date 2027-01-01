import { hash } from './hash'
import { tieProblem } from './tie'
import type { Bound, Id, Project, Tie, WrittenDimension } from './types'
import { byId, clean, differ, find, known } from './values'

/** Two written values that differ by more than this always raise a question. */
export const WRITTEN_GAP = 0.01

/** Everything written about one length of the building, or about one height. */
export interface Written {
  /** Changes when a written value changes, so that an answer holds only for what was asked. */
  id: Id
  bounds: readonly [Bound, Bound]
  along?: number
  dimensions: WrittenDimension[]
  /** The value that the architect chose, or 'keep', when the written values were contradictory. */
  choice: number | 'keep' | undefined
}

/** A height between two levels. */
interface WrittenHeight extends Written {
  low: Id
  high: Id
  /** Whether the project tells which level is above the other. The dimension itself does not say it. */
  isOrderKnown: boolean
}

/** A total with the figures that make it up. */
export interface Chain {
  /** As that of a length, it follows what is written. */
  id: Id
  total: WrittenDimension
  parts: WrittenDimension[]
  /** What counts for the total and for each part: what was chosen, or else what is written. */
  figure: number
  figures: number[]
  sum: number
  /** Where the parts follow each other in the model, with the length of each one. Parts that are totals give way to their own parts. */
  run: Run | undefined
}

/** Figures that follow each other in the building. `of` names the written dimension of each one. */
interface Run {
  bounds: Bound[]
  along?: number
  figures: number[]
  of: Id[]
}

/** Only the values count: the same height read once more changes nothing. */
const fingerprint = (values: number[]) => hash([...values].sort((a, b) => a - b).join(';'))

const keyOf = (bound: Bound) => Object.entries(bound).sort(([a], [b]) => (a < b ? -1 : 1)).join(' ')

/** What a figure runs between in the model. A total without an indication of its own goes from one end of its parts to the other. */
function tieOf(project: Project, { measures }: WrittenDimension, within: readonly Id[] = []): Tie | undefined {
  if (measures.kind === 'levels') return { from: { kind: 'level', level: measures.from }, to: { kind: 'level', level: measures.to } }
  if (measures.between) return tieProblem(project, measures.between) ? undefined : measures.between
  if (measures.kind === 'length') return undefined
  const run = linked(partsOf(project, measures.parts, within).map((part) => tieOf(project, part, [...within, part.id])))
  const [from, to] = [run?.bounds[0], run?.bounds.at(-1)]
  return from && to && { from, to, ...(run?.along !== undefined && { along: run.along }) }
}

/** The core refuses a total that is a part of itself, and a file from elsewhere could still hold one. */
const partsOf = (project: Project, parts: readonly Id[], within: readonly Id[]) => parts.flatMap((id) => (within.includes(id) ? [] : find(project.dimensions, id) ?? []))

/** Puts lengths end to end, each one starting where another stops. `order` gives their place in the list. */
function linked(ties: ReadonlyArray<Tie | undefined>): { bounds: Bound[]; order: number[]; along?: number } | undefined {
  if (ties.length === 0 || !ties.every((tie) => tie !== undefined)) return undefined
  const ends = ties.flatMap((tie, i) => [{ i, bound: tie.from, other: tie.to }, { i, bound: tie.to, other: tie.from }])
  const at = (bound: Bound) => ends.filter((end) => keyOf(end.bound) === keyOf(bound))
  const start = ends.find(({ bound }) => at(bound).length === 1)
  if (!start) return undefined
  const [bounds, order]: [Bound[], number[]] = [[start.bound], []]
  for (let next: (typeof ends)[number] | undefined = start; next; ) {
    order.push(next.i)
    bounds.push(next.other)
    next = at(next.other).find(({ i }) => !order.includes(i))
  }
  const along = ties.find((tie) => tie.along !== undefined)?.along
  return order.length === ties.length ? { bounds, order, ...(along !== undefined && { along }) } : undefined
}

export interface Figures {
  lengths: Written[]
  chains: Chain[]
}

/** All that is written on the sheets about what is built, put together. */
export function readFigures(project: Project): Figures {
  const dimensions = Object.values(project.dimensions).sort(byId)
  const groups = new Map<string, { bounds: [Bound, Bound]; along?: number; dimensions: WrittenDimension[] }>()
  for (const dimension of dimensions) {
    // A total that says nothing of its own is compared with its parts, and these with the model.
    const tie = dimension.measures.kind === 'chain' && !dimension.measures.between ? undefined : tieOf(project, dimension)
    if (!tie) continue
    const { from, to, along } = tie
    const isLevels = from.kind === 'level' && to.kind === 'level'
    const key = isLevels ? `height:${[from.level, to.level].sort().join(':')}`
      : `length:${hash([...[from, to].map(keyOf).sort(), along === undefined ? '' : ((along % 180) + 180) % 180].join(' '))}`
    const group = groups.get(key) ?? { bounds: [from, to], ...(along !== undefined && { along }), dimensions: [] }
    group.dimensions.push(dimension)
    groups.set(key, group)
  }
  const lengths = [...groups].map(([key, group]): Written => {
    const id = `${key}#${fingerprint([...new Set(group.dimensions.map(({ value }) => value))])}`
    return { id, ...group, choice: find(project.settled, id)?.choice }
  })
  const chosen = new Map(lengths.flatMap(({ choice, dimensions }) => (typeof choice === 'number' ? dimensions.map(({ id }) => [id, choice] as const) : [])))
  const chains = new Map<Id, Chain>()
  for (const dimension of dimensions) chainOf(dimension, [dimension.id])
  return { lengths, chains: [...chains.values()] }

  function chainOf(total: WrittenDimension, within: readonly Id[]): Chain | undefined {
    if (total.measures.kind !== 'chain') return undefined
    const made = chains.get(total.id)
    if (made) return made
    const parts = partsOf(project, total.measures.parts, within)
    const inner = parts.map((part) => chainOf(part, [...within, part.id]))
    const figures = parts.map((part, i) => figureOf(part, inner[i]))
    const figure = chosen.get(total.id) ?? total.value
    const chain: Chain = {
      id: `chain:${total.id}#${total.value}:${fingerprint(parts.map(({ value }) => value))}`, total, parts, figure, figures,
      sum: clean(figures.reduce((sum, value) => sum + value, 0)), run: undefined,
    }
    const links = linked(parts.map((part) => tieOf(project, part, [...within, part.id])))
    if (links) {
      const runs = links.order.map((i, k): Run => {
        const own = inner[i]?.run
        const [from, to] = [links.bounds[k]!, links.bounds[k + 1]!]
        if (!own || differ(inner[i]!.sum, figures[i]!, WRITTEN_GAP)) return { bounds: [from, to], figures: [figures[i]!], of: [parts[i]!.id] }
        return keyOf(own.bounds[0]!) === keyOf(from) ? own
          : { bounds: own.bounds.toReversed(), figures: own.figures.toReversed(), of: own.of.toReversed() }
      })
      chain.run = {
        bounds: [links.bounds[0]!, ...runs.flatMap(({ bounds }) => bounds.slice(1))], figures: runs.flatMap((run) => run.figures),
        of: runs.flatMap((run) => run.of),
        ...(links.along !== undefined && { along: links.along }),
      }
    }
    chains.set(total.id, chain)
    return chain
  }

  function figureOf(dimension: WrittenDimension, chain: Chain | undefined): number {
    const settled = chain && find(project.settled, chain.id)?.choice
    return chosen.get(dimension.id) ?? (typeof settled === 'number' ? settled : dimension.value)
  }
}

export const writtenHeights = (project: Project, { lengths }: Figures): WrittenHeight[] => lengths.flatMap((written): WrittenHeight[] => {
  const { bounds: [low, high] } = fromBelow(project, written)
  if (low.kind !== 'level' || high.kind !== 'level') return []
  return [{ ...written, bounds: [low, high], low: low.level, high: high.level, isOrderKnown: isAbove(project, high.level, low.level) !== undefined }]
})

/** Heights between levels are told from the lower one to the upper one. */
export function fromBelow(project: Project, written: Written): Written {
  const [from, to] = written.bounds
  return from.kind === 'level' && to.kind === 'level' && isAbove(project, from.level, to.level) ? { ...written, bounds: [to, from] } : written
}

/** Whether a level is above another one, from the elevations, the storeys, or what is built between them. */
function isAbove(project: Project, level: Id, other: Id): boolean | undefined {
  const elevationOf = (id: Id) => known(find(project.levels, id)?.elevation)
  const [a, b] = [elevationOf(level), elevationOf(other)]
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
