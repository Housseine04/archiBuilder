import { WRITTEN_GAP } from './figures'
import { capital, list, measure, quoted } from './french'
import { hash } from './hash'
import { upwards } from './motions'
import { asked, STAYS } from './open'
import type { Open, Option } from './open'
import { byFigure, originText } from './origins'
import type { Candidate, Field, GlobalValue, Origin, Project, Question, Value } from './types'
import { clean, differ, find, given } from './values'
import type { ValueWords } from './value-names'
import type { Write } from './writes'

export type Place = { in: Question['concerns'][number]['in']; id: string; field: Field } | { setting: Field }

/** A value that the building needs, wherever it is kept, with every place that one answer fills. */
export interface Wanted {
  id: string
  importance: Question['importance']
  value: Value
  unit: GlobalValue['unit']
  words: ValueWords
  places: Place[]
  /** What needs it, besides the places that hold it. */
  users: Question['concerns']
  /** Values that follow from something else that is written. */
  calculated?: readonly Option[]
  /** These are the two sides of a level, and do not contradict each other. */
  isEitherSide?: boolean
}

/** Angles that differ by less than this are the same slope, seen twice. */
const ANGLE_GAP = 1

type Found = Pick<Candidate, 'value' | 'origin'>

/** Everything that was found for a value, with the one that the model shows first. */
const foundFor = (value: Value): Found[] => (value.status === 'confirmed' ? [] : [...(value.status === 'proposed' ? [value] : []), ...(value.candidates ?? [])])

/** How far apart two figures can be and still say the same. */
function limitOf(project: Project, a: Found, b: Found, unit: GlobalValue['unit']): number {
  if (unit !== 'm') return unit === 'deg' ? ANGLE_GAP : 0
  const { length, ratio } = project.settings.tolerance
  return [a, b].some(({ origin }) => origin.kind === 'measured') ? Math.max(length, ratio * Math.max(a.value, b.value)) : WRITTEN_GAP
}

const disagree = (project: Project, found: readonly Found[], unit: GlobalValue['unit']) =>
  found.some((a, i) => found.slice(i + 1).some((b) => differ(a.value, b.value, limitOf(project, a, b, unit))))

/**
 * A plan is right about what it says. When every written figure agrees and only the picture measures something else, the figure was perhaps
 * read wrongly: the plan does not contradict itself.
 */
function misreadIn(project: Project, found: readonly Found[], unit: GlobalValue['unit']): { written: number; measured: number[] } | null {
  const of = (kind: Origin['kind']) => found.filter(({ origin }) => origin.kind === kind)
  const [written, measured] = [of('written'), of('measured')]
  if (!written[0] || measured.length === 0 || written.length + measured.length < found.length || disagree(project, written, unit)) return null
  return { written: written[0].value, measured: [...new Set(measured.map(({ value }) => value))].sort((a, b) => a - b) }
}

/** Whether the architect has something to say about a value. A proposed one that nothing contradicts is only to be accepted. */
export const isOpen = (project: Project, value: Value, unit: GlobalValue['unit']): boolean =>
  value.status === 'unknown' || disagree(project, foundFor(value), unit)

/** Tells values apart by what was found for them, and not by their order. */
export const figuresOf = (value: Value): string => {
  const figures = [...new Set(foundFor(value).map((found) => found.value))].sort((a, b) => a - b)
  return figures.length === 0 ? '' : `#${hash([value.status === 'proposed' ? value.value : '', ...figures].join(';'))}`
}

/** One question for a value that is missing, or that was found several times with different figures. */
export function valueQuestion(project: Project, { id, importance, value, unit, words, places, users, calculated = [], isEitherSide }: Wanted): Open {
  const shown = value.status === 'unknown' ? undefined : value.value
  const options: Option[] = byFigure(foundFor(value)).map(({ value: figure, origins }) => ({
    value: figure, origin: origins[0]!, label: `${measure(figure, unit)}, ${originText(project, origins)}${effectOn(project, places, shown, figure)}`,
    ...movedBy(places, shown, figure), writes: writesTo(places, figure, origins[0]!),
  }))
  options.push(...calculated.filter((option) => !options.some((found) => !differ(found.value, option.value, 0))))
  const figures = options.map((option) => option.value).sort((a, b) => a - b)
  const spread = figures.length > 0 ? clean(figures.at(-1)! - figures[0]!) : 0
  const isDisputed = disagree(project, foundFor(value), unit) || (calculated.length > 0 && !isEitherSide && differ(spread, 0, WRITTEN_GAP))

  const misread = isDisputed && calculated.length === 0 ? misreadIn(project, foundFor(value), unit) : null
  const meanwhile = shown === undefined ? '' : ` En attendant, la maquette montre ${measure(shown, unit)}.`

  const open = asked({
    id: id + figuresOf(value), kind: shown === undefined ? 'missing' : 'contradiction', importance, ...(unit !== 'm' && { unit }),
    text: misread
      ? `Pour ${words.name}, le chiffre lu est ${measure(misread.written, unit)}, mais le dessin mesure ${list(misread.measured.map((figure) => measure(figure, unit)))} (écart de ${
        measure(spread, unit)}).${meanwhile} Le plan fait foi : le chiffre a-t-il été bien lu ?`
      : isDisputed
        ? `On trouve ${figures.length === 2 ? 'deux' : 'plusieurs'} valeurs pour ${words.name} : ${list(figures.map((figure) => measure(figure, unit)))} (écart de ${
          measure(spread, unit)}).${meanwhile} Laquelle retenir ?`
        : words.question,
    ...(isDisputed && { difference: spread }),
    ...settingOf(places),
    concerns: [...places.flatMap((place) => ('in' in place ? [place] : [])), ...users],
  }, options, {
    other: (figure) => [{ value: figure, origin: { kind: 'architect' }, label: measure(figure, unit), writes: writesTo(places, figure) }],
    keep: value.status === 'proposed'
      ? { writes: writesTo(places, value.value, value.origin), settle: [] }
      : { refused: "Cette valeur est inconnue : il n'y a rien à garder." },
  })
  return { ...open, alternatives: options.map(({ writes }) => writes) }
}

const settingOf = (places: readonly Place[]): Pick<Question, 'setting'> => {
  const place = places.find((one) => 'setting' in one)
  return place && 'setting' in place ? { setting: place.setting } : {}
}

export const writesTo = (places: readonly Place[], value: number, origin?: Origin): Write[] =>
  places.map((place) => {
    const to = origin ? { status: 'confirmed', value, origin } : given(value)
    return 'in' in place ? { ...place, to } : { setting: true, field: place.setting, to }
  })

/** A level takes along all that stands on it, so that its way is told. Of any other value, the figure says it all. */
function effectOn(project: Project, places: readonly Place[], shown: number | undefined, figure: number): string {
  const level = levelAt(places)
  if (!level || shown === undefined) return shown === figure ? ` : ${STAYS}` : ''
  if (shown === figure) return ` : ${STAYS}`
  const { one, how } = upwards(clean(figure - shown))
  return ` : le niveau ${quoted(find(project.levels, level)?.name ?? level)} ${one} ${how}`
}

const movedBy = (places: readonly Place[], shown: number | undefined, figure: number): Pick<Option, 'moves'> => {
  const level = levelAt(places)
  return level && shown !== undefined && shown !== figure ? { moves: [level] } : {}
}

const levelAt = ([place]: readonly Place[]) => (place && 'in' in place && place.in === 'levels' ? place.id : undefined)

/** A figure found beside the one that is shown, too close to it for a question and too far to be left unsaid. */
export function uncertainFigure(project: Project, { value, unit, words: { name } }: Wanted): string | undefined {
  if (value.status !== 'proposed' || unit !== 'm' || isOpen(project, value, unit)) return undefined
  const far = value.candidates?.find((one) => differ(one.value, value.value, project.settings.tolerance.uncertain))
  return far && `${capital(name)} : ${measure(value.value, unit)} dans la maquette et ${measure(far.value, unit)}, ${originText(project, [far.origin])}. À vérifier.`
}
