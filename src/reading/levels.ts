import type { Command, Id, Project, Value, WrittenDimension } from '../core/types'
import { differ, find, known } from '../core/values'
import { assemblyThickness } from '../plan'
import { dimensionSteps } from './dimensions'
import { figureOf, metres, unitOfThickness } from './figures'
import { elementId, sharedId } from './ids'
import type { Note, Of, Step, Thing } from './types'
import { between, seenAt, written, type Source } from './values'
import type { Upright } from './upright'

/** Two levels this close are the same one, in metres: what a screed or a rounded figure changes. */
const SAME = 0.12

/** What a section or a façade says about heights: the levels, the figures between them and the thickness of the floors. */
export function levelSteps(project: Project, source: Source, upright: Upright, things: readonly Thing[], near: number, name: string): { steps: Step[]; notes: Note[] } {
  const marks = things.flatMap((thing) => (thing.kind === 'level' ? elevationOf(thing, source) : []))
  const matched = matchLevels(project, marks)
  const steps: Step[] = []
  const notes: Note[] = []
  const zero = [...matched].find(([, { value }]) => value === 0)?.[0]
    ?? Object.values(project.levels).find(({ elevation }) => known(elevation) === 0)?.id
  const given = new Set<Id>()
  for (const mark of marks) {
    const level = [...matched].find(([, one]) => one === mark || (one.value === mark.value))?.[0]
    if (!level) {
      notes.push({ sheet: source.sheet, at: mark.thing.at, text: `Le niveau « ${mark.thing.text} »${mark.thing.name ? ` (${mark.thing.name})` : ''} ne correspond à aucun étage : il n'est pas repris.` })
      continue
    }
    const commands: Command[] = []
    if (find(project.levels, level)!.elevation.status === 'unknown' && !given.has(level)) {
      const elevation: Value = { status: 'proposed', value: mark.value, origin: { kind: 'written', sheet: source.sheet, at: mark.thing.at, text: mark.thing.text }, certainty: mark.thing.certainty }
      commands.push({ do: 'set', in: 'levels', id: level, field: ['elevation'], to: elevation })
      given.add(level)
    }
    if (zero && zero !== level && mark.value !== 0) {
      const [from, to] = mark.value > 0 ? [zero, level] : [level, zero]
      commands.push(dimension({ id: elementId(source.sheet, mark.thing.id), sheet: source.sheet, value: Math.abs(mark.value), seen: seenAt(source, mark.thing.at, mark.thing.certainty, true), measures: { kind: 'levels', from, to } }))
    }
    if (commands.length > 0) steps.push({ thing: mark.thing.id, commands })
  }

  // A figure that runs from one level to another is a height of the building. The others are kept as they are.
  const levelAt = (y: number): Id | undefined => {
    const spot = marks.find((mark) => Math.abs(mark.thing.at[1] - y) <= near)
    return spot && [...matched].find(([, one]) => one.value === spot.value)?.[0]
  }
  for (const step of dimensionSteps(source, near, name)) {
    const { ends } = source.scale.measures.find(({ figure }) => figure.id === step.thing)!.figure
    const [low, high] = [...ends].sort((a, b) => b[1] - a[1]).map(([, y]) => levelAt(y))
    const isUpright = Math.abs(ends[0][0] - ends[1][0]) <= near
    const [command] = step.commands
    const entry = command!.do === 'add' ? command!.entry as unknown as WrittenDimension : null
    const isHeight = isUpright && low && high && low !== high && entry!.measures.kind === 'length'
    steps.push(isHeight ? { thing: step.thing, commands: [dimension({ ...entry!, measures: { kind: 'levels', from: low, to: high } })] } : step)
  }
  for (const floor of things) if (floor.kind === 'floor') {
    const commands = floorCommands(project, source, upright, floor)
    if (commands.length > 0) steps.push({ thing: floor.id, commands })
  }
  return { steps, notes }
}

const dimension = (entry: WrittenDimension): Command => ({ do: 'add', to: 'dimensions', entry: { ...entry } })

export interface Mark {
  thing: Of<'level'>
  value: number
}

export function elevationOf(thing: Of<'level'>, { unit }: Pick<Source, 'unit'>): Mark[] {
  const figure = figureOf(thing.text)
  return figure ? [{ thing, value: metres(figure, figure.unit ?? (figure.number === 0 ? 'm' : unit ?? 'm')) }] : []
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
  const thickness = floor.thickness ? written({ ...source, unit: unitOfThickness(floor.thickness, source.unit) }, floor.thickness, floor.at, floor.certainty, drawn) : between(source, [top, bottom], drawn, floor.at, floor.certainty)
  const value = known(thickness)
  if (value === undefined || value <= 0) return []
  const level = Object.values(project.levels).find(({ elevation }) => !differ(known(elevation) ?? Infinity, upright.elevation(top[1]), SAME))
  const isRoof = level !== undefined && !Object.values(project.storeys).some((storey) => storey.level === level.id)
  const under = find(project.globals, sharedId(isRoof ? 'under-roof' : 'under-floor'))
  const words = isRoof ? /toit/i : /plancher|dalle/i
  const open = Object.values(project.assemblies).find(({ id, name, layers }) => words.test(name) && layers.length === 1 && assemblyThickness(project, id) === undefined)
  return [
    ...(under?.value.status === 'unknown' ? [{ do: 'set', in: 'globals', id: under.id, field: ['value'], to: { ...thickness, value: -value } } satisfies Command] : []),
    ...(open && 'status' in open.layers[0]!.thickness && open.layers[0]!.thickness.status === 'unknown'
      ? [{ do: 'set', in: 'assemblies', id: open.id, field: ['layers', 0, 'thickness'], to: thickness } satisfies Command] : []),
  ]
}
