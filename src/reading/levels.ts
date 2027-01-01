import type { Command, Id, Project, Tie, Value, WrittenDimension } from '../core/types'
import { clean, differ, find, known } from '../core/values'
import { PLATES } from './assemblies'
import { dimensionSteps } from './dimensions'
import { figureOf, metres } from './figures'
import { undersideOf } from './heights'
import { elementId } from './ids'
import type { Note, Of, Step, Thing } from './types'
import { between, said, seenAt, withFound, written, type Source } from './values'
import type { Upright } from './upright'

/** Two levels this close are the same one, in metres: what a screed or a rounded figure changes. */
const SAME = 0.12
/** Two written heights that differ by more than this are asked about, in metres. */
const WRITTEN_GAP = 0.01

/** What a section or a façade says about heights: the levels, the figures between them and the thickness of the floors. */
export function levelSteps(project: Project, source: Source, upright: Upright, things: readonly Thing[], near: number, name: string): { steps: Step[]; notes: Note[] } {
  const marks = things.flatMap((thing) => (thing.kind === 'level' ? elevationOf(thing, source) : [])).map((mark) => fitting(mark, upright))
  const matched = matchLevels(project, marks)
  const steps: Step[] = []
  const notes: Note[] = []
  const zero = [...matched].find(([, { value }]) => value === 0)?.[0]
    ?? Object.values(project.levels).find(({ elevation }) => known(elevation) === 0)?.id
  const given = new Set<Id>()
  for (const mark of marks) {
    const level = [...matched].find(([, one]) => one === mark || (one.value === mark.value))?.[0]
    if (!level) {
      const entry = zero && roofHeight(project, mark, zero)
      if (entry) {
        steps.push({ thing: mark.thing.id, commands: [dimension({ id: elementId(source.sheet, mark.thing.id), sheet: source.sheet, seen: seenAt(source, mark.thing.at, mark.thing.certainty, true), ...entry })] })
        continue
      }
      notes.push({ sheet: source.sheet, at: mark.thing.at, text: `Le niveau « ${mark.thing.text} »${mark.thing.name ? ` (${mark.thing.name})` : ''} ne correspond à aucun étage : il n'est pas repris.` })
      continue
    }
    const commands: Command[] = []
    if (find(project.levels, level)!.elevation.status === 'unknown' && !given.has(level)) {
      commands.push({ do: 'set', in: 'levels', id: level, field: ['elevation'], to: foundElevation(source, mark) })
      given.add(level)
    }
    if (zero && zero !== level && mark.value !== 0) {
      const [from, to] = mark.value > 0 ? [zero, level] : [level, zero]
      commands.push(dimension({ id: elementId(source.sheet, mark.thing.id), sheet: source.sheet, value: Math.abs(mark.value), seen: seenAt(source, mark.thing.at, mark.thing.certainty, true), measures: { kind: 'levels', from, to } }))
    }
    if (commands.length > 0) steps.push({ thing: mark.thing.id, commands })
  }

  // A figure that runs from one level to another is a height of the building. One that stops at a level that no storey has is
  // compared with what this level says. The others are kept as they are.
  const markAt = (y: number): Mark | undefined => marks.find((mark) => Math.abs(mark.thing.at[1] - y) <= near)
  const levelOf = (mark: Mark | undefined): Id | undefined => mark && [...matched].find(([, one]) => one.value === mark.value)?.[0]
  for (const step of dimensionSteps(source, near, name)) {
    const { ends } = source.scale.measures.find(({ figure }) => figure.id === step.thing)!.figure
    const [from, to] = [...ends].sort((a, b) => b[1] - a[1]).map(([, y]) => markAt(y))
    const [low, high] = [levelOf(from), levelOf(to)]
    const isUpright = Math.abs(ends[0][0] - ends[1][0]) <= near
    const [command] = step.commands
    const entry = command!.do === 'add' ? command!.entry as unknown as WrittenDimension : null
    if (!entry || entry.measures.kind !== 'length' || !isUpright || !from || !to) steps.push(step)
    else if (low && high && low !== high) steps.push({ thing: step.thing, commands: [dimension({ ...entry, measures: { kind: 'levels', from: low, to: high } })] })
    else if (!low || !high) steps.push({ thing: step.thing, commands: besideLevels(source, entry, from, to, name) })
    else steps.push(step)
  }
  for (const floor of things) if (floor.kind === 'floor') {
    const commands = floorCommands(project, source, upright, floor)
    if (commands.length > 0) steps.push({ thing: floor.id, commands })
  }
  return { steps, notes }
}

/** What two levels of the sheet say of the height that a figure gives too. The core asks when they disagree, as for a total and its parts. */
function besideLevels(source: Source, figure: WrittenDimension, from: Mark, to: Mark, name: string): Command[] {
  const value = clean(to.value - from.value)
  if (value <= 0 || !differ(value, figure.value, WRITTEN_GAP)) return [dimension(figure)]
  const levels: WrittenDimension = {
    id: `${figure.id}.niveaux`, sheet: source.sheet, value, at: [from.thing.at, to.thing.at],
    seen: seenAt(source, to.thing.at, Math.min(from.thing.certainty, to.thing.certainty), true),
    measures: { kind: 'length', label: `Du niveau ${from.thing.text} au niveau ${to.thing.text} sur ${name}` },
  }
  return [dimension(levels), dimension({ ...figure, measures: { kind: 'chain', parts: [levels.id] } })]
}

const dimension = (entry: WrittenDimension): Command => ({ do: 'add', to: 'dimensions', entry: { ...entry } })

export interface Mark {
  thing: Of<'level'>
  value: number
  /** What else it may say. */
  other?: { value: number; text: string }
}

export function elevationOf(thing: Of<'level'>, { unit }: Pick<Source, 'unit'>): Mark[] {
  const [value, other] = [thing.text, thing.others?.text].map((text) => {
    const figure = text === undefined ? null : figureOf(text)
    return figure ? metres(figure, figure.unit ?? (figure.number === 0 ? 'm' : unit ?? 'm')) : undefined
  })
  return value === undefined ? [] : [{ thing, value, ...(other !== undefined && other !== value && { other: { value: other, text: thing.others!.text! } }) }]
}

/** Of two readings, the one that is where the mark is drawn. When both can be there, they both stay. */
function fitting(mark: Mark, { elevation, place }: Upright): Mark {
  const { thing, value, other } = mark
  if (!other) return mark
  const drawn = elevation(thing.at[1])
  const [far, otherFar] = [value, other.value].map((one) => Math.abs(one - drawn)) as [number, number]
  const [near, further] = [Math.min(far, otherFar), Math.max(far, otherFar)]
  const [first, second]: [Mark, Mark['other']] = far <= otherFar ? [{ thing, value }, other] : [{ thing: { ...thing, text: other.text }, value: other.value }, { value, text: thing.text }]
  return near <= place.precision && further > 2 * place.precision ? first : { ...first, other: second! }
}

function foundElevation({ sheet }: Source, { thing: { at, text, certainty }, value, other }: Mark): Value {
  const from = (written: string) => ({ kind: 'written', sheet, at, text: written }) as const
  return { status: 'proposed', value, origin: from(text), certainty, ...(other && { candidates: [{ value: other.value, origin: from(other.text), certainty }] }) }
}

/** « Faîtage » and « Égout » are heights of a roof, which no level of the project has. */
const ROOF_MARKS = [{ kind: 'ridge', words: /fa[îi]t/i, label: 'Hauteur du faîtage' }, { kind: 'top', words: /[ée]gout|rive/i, label: "Hauteur de l'égout" }] as const

/** The roof is the one that has slopes. Null when the project has none, or several. */
function roofHeight(project: Project, { thing, value }: Mark, zero: Id): Pick<WrittenDimension, 'value' | 'measures'> | null {
  const mark = ROOF_MARKS.find(({ words }) => words.test(thing.name ?? ''))
  const roofs = Object.values(project.elements).filter((element) => element.type === 'roof' && Object.keys(element.slopes).length > 0)
  if (!mark || roofs.length !== 1 || value <= 0) return null
  const between: Tie = { from: { kind: 'level', level: zero }, to: { kind: mark.kind, element: roofs[0]!.id } }
  return { value, measures: { kind: 'length', label: mark.label, between } }
}

/** Which level of the project each mark gives: by its name, by its height when it is known, then by order when there are as many. */
export function matchLevels(project: Project, marks: readonly Mark[]): Map<Id, Mark> {
  const matched = new Map<Id, Mark>()
  const values = new Set<number>()
  const match = (id: Id | undefined, mark: Mark) => {
    if (id === undefined || matched.has(id) || values.has(mark.value)) return
    matched.set(id, mark)
    values.add(mark.value)
  }
  const plain = (name: string) => name.toLowerCase().replace(/niveau|étage|[^\p{L}\p{N}+-]/gu, '')
  const names = [...Object.values(project.levels).map(({ id, name }) => [plain(name), id] as const), ...Object.values(project.storeys).map(({ level, name }) => [plain(name), level] as const)]
  for (const mark of marks) if (mark.thing.name) match(names.find(([name]) => name !== '' && name === plain(mark.thing.name!))?.[1], mark)
  const ground = Object.values(project.storeys).find(({ order }) => order === 0)?.level
  for (const mark of marks) if (mark.value === 0) match(ground, mark)
  const levels = Object.values(project.levels)
  for (const mark of marks) match(levels.find(({ id, elevation }) => !matched.has(id) && Math.abs((known(elevation) ?? Infinity) - mark.value) <= SAME)?.id, mark)

  const orders = new Map(Object.values(project.storeys).map(({ level, order }) => [level, order]))
  const last = Math.max(0, ...orders.values()) + 1
  const left = levels.filter(({ id, elevation }) => !matched.has(id) && elevation.status === 'unknown').sort((a, b) => (orders.get(a.id) ?? last) - (orders.get(b.id) ?? last))
  const open = [...new Map(marks.filter(({ value }) => !values.has(value)).map((mark) => [mark.value, mark])).values()].sort((a, b) => a.value - b.value)
  if (left.length === open.length) left.forEach(({ id }, i) => match(id, open[i]!))
  return matched
}

/** The thickness of a floor answers for its composition, and for how far below the next level the walls stop. */
function floorCommands(project: Project, source: Source, upright: Upright, floor: Of<'floor'>): Command[] {
  const [top, bottom] = [...floor.ends].sort((a, b) => a[1] - b[1]) as [typeof floor.ends[0], typeof floor.ends[0]]
  const drawn = upright.elevation(top[1]) - upright.elevation(bottom[1])
  const thickness = floor.thickness ? written(source, said(floor, 'thickness'), floor.at, floor.certainty, drawn) : between(source, [top, bottom], drawn, floor.at, floor.certainty)
  const value = known(thickness)
  if (value === undefined || value <= 0) return []
  const level = Object.values(project.levels).find(({ elevation }) => !differ(known(elevation) ?? Infinity, upright.elevation(top[1]), SAME))
  const isRoof = level !== undefined && !Object.values(project.storeys).some((storey) => storey.level === level.id)
  const under = find(project.globals, undersideOf(isRoof ? 'roof' : 'floor'))
  const plates = Object.values(project.assemblies).flatMap(({ id, name, layers }) => {
    const [layer] = layers
    return PLATES[isRoof ? 'roof' : 'slab'].words.test(name) && layers.length === 1 && 'status' in layer!.thickness ? [{ id, thickness: layer!.thickness }] : []
  })
  const plate = plates.find((one) => one.thickness.status === 'unknown') ?? plates[0]
  const [below, whole] = [under && withFound(under.value, downwards(thickness), source), plate && withFound(plate.thickness, thickness, source)]
  return [
    ...(below ? [{ do: 'set', in: 'globals', id: under!.id, field: ['value'], to: below } satisfies Command] : []),
    ...(whole ? [{ do: 'set', in: 'assemblies', id: plate!.id, field: ['layers', 0, 'thickness'], to: whole } satisfies Command] : []),
  ]
}

/** From a thickness to how far under the next level the walls stop. */
const downwards = (value: Value): Value => ({
  ...value, ...('value' in value && { value: -value.value }), ...('candidates' in value && value.candidates && { candidates: value.candidates.map((one) => ({ ...one, value: -one.value })) }),
}) as Value
