import { metres } from '../core/french'
import type { Project, Sheet, Storey } from '../core/types'
import { find, known } from '../core/values'
import { figureOf, metres as inMetres } from './figures'
import { elevationOf } from './levels'
import { readLines } from './lines'
import { facadeIn, lettersOf, orderIn } from './names'
import { scaleOf } from './scale'
import type { KeptReading, Reading, Suggestion } from './types'

/** How much each clue says by itself. */
const SAYS = { title: 0.9, level: 0.7, steps: 0.6, width: 0.3, kind: 0.35 }
/** In metres. */
const SAME = { level: 0.06, width: 0.03 }

/** What a sheet may show, the likeliest first, with the clues. Only the architect decides. */
export function suggestionsFor(project: Project, sheet: Sheet, kept: KeptReading, others: readonly KeptReading[] = []): Suggestion[] {
  const { reading } = readLines(kept)
  const kind = reading.shows?.kind
  const title = `${reading.shows?.name ?? ''} ${sheet.name}`
  if (kind === 'section') {
    const letters = lettersOf(reading.shows?.name ?? sheet.name)
    const line = Object.values(project.sections).find(({ name }) => letters !== '' && lettersOf(name) === letters)
    return [said('section', line?.id ?? null, line?.name ?? (letters ? `Coupe ${letters}` : 'Nouvelle coupe'), letters ? ['title'] : ['kind'], [letters ? `la feuille porte les lettres ${letters}` : "c'est une coupe, sans lettres lues"])]
  }
  if (kind === 'elevation') {
    const side = facadeIn(project, title)
    if (side) return [said('elevation', side, project.elevations[side]!.name, ['title'], ['le titre de la feuille'])]
    return Object.values(project.elevations).map(({ id, name }) => said('elevation', id, name, ['kind'], ["c'est une façade, sans orientation lue"]))
  }
  if (kind !== 'plan') return []

  const order = orderIn(title)
  const steps = reading.things.flatMap((thing) => (thing.kind === 'stair' && thing.steps ? [thing.steps] : [])).sort((a, b) => a[0] - b[0])[0]
  const width = widthOf(reading, sheet)
  const sameWidth = width === null ? [] : others.flatMap((other) => {
    const there = find(project.sheets, other.sheet)
    const found = there && there.id !== sheet.id ? widthOf(readLines(other).reading, there) : null
    return there && found !== null && Math.abs(found - width) <= SAME.width ? [there.name] : []
  })
  const marks = reading.things.flatMap((thing) => (thing.kind === 'level' ? elevationOf(thing, reading) : []))
  const storeys = Object.values(project.storeys).sort((a, b) => a.order - b.order)
  // « Plan demi-niveau garage »: the whole name of a storey says more than its number.
  const named = longestOf(storeys.filter(({ name }) => plain(title).includes(plain(name))))
  const found = storeys.map((storey) => {
    const level = known(find(project.levels, storey.level)?.elevation)
    const mark = marks.find(({ value }) => level !== undefined && Math.abs(value - level) <= SAME.level)
    const clues: Array<readonly [keyof typeof SAYS, string]> = [
      ...((named.length > 0 ? named.includes(storey) : order === storey.order) ? [['title', `le titre dit « ${(reading.shows?.name ?? sheet.name).trim()} »`] as const] : []),
      ...(mark ? [['level', `le niveau « ${mark.thing.text} » y est écrit`] as const] : []),
      ...(steps && steps[0] === firstStep(project, storey.order) ? [['steps', `les marches y vont de ${steps[0]} à ${steps[1]}`] as const] : []),
      ...(sameWidth.length > 0 ? [['width', `même largeur que ${sameWidth[0]} : ${metres(width!)}`] as const] : []),
    ]
    return said('plan', storey.id, storey.name, clues.map(([clue]) => clue), clues.map(([, text]) => text))
  }).filter(({ reasons }) => reasons.length > 0)
  if (order !== null && !storeys.some((storey) => storey.order === order)) {
    found.push(said('plan', null, order === 0 ? 'RDC' : order > 0 ? `R+${order}` : `R${order}`, ['title'], ["le titre nomme un étage que le projet n'a pas encore"]))
  }
  // Without any clue, it is still a plan: there is nothing to choose from.
  if (found.length === 0 && storeys.length === 1) found.push(said('plan', storeys[0]!.id, storeys[0]!.name, ['kind'], ["c'est un plan, et le projet n'a que cet étage"]))
  if (found.length === 0 && storeys.length === 0) found.push(said('plan', null, 'RDC', ['kind'], ["c'est un plan, et le projet n'a pas encore d'étage"]))
  return found.sort((a, b) => b.certainty - a.certainty)
}

const plain = (text: string) => ` ${text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9+]+/g, ' ').trim()} `

/** « Salon haut » is meant where « Salon » is written in it too. */
const longestOf = (storeys: readonly Storey[]) => storeys.filter(({ name }) => !storeys.some((other) => other.name !== name && plain(other.name).includes(plain(name))))

const said = (kind: Suggestion['shows']['kind'], id: string | null, name: string, clues: Array<keyof typeof SAYS>, reasons: string[]): Suggestion =>
  ({ shows: { kind, id, name }, reasons, certainty: Math.round((1 - clues.reduce((doubt, clue) => doubt * (1 - SAYS[clue]), 1)) * 100) / 100 })

/** Steps are numbered from the bottom of the building: a storey starts where the one below ends. Undefined while a stair below has no number. */
function firstStep(project: Project, order: number): number | undefined {
  let first = 1
  for (let below = 0; below < order; below++) {
    const storey = Object.values(project.storeys).find((one) => one.order === below)
    const stair = Object.values(project.elements).find((element) => element.type === 'stair' && element.storey === storey?.id)
    const risers = stair?.type === 'stair' && 'status' in stair.risers ? known(stair.risers) : undefined
    if (risers === undefined) return undefined
    first += risers
  }
  return order < 0 ? undefined : first
}

/** The longest figure across the sheet, as it is written. */
function widthOf(reading: Reading, sheet: Sheet): number | null {
  const across = scaleOf(reading, sheet)?.measures.filter(({ figure: { ends: [a, b] } }) => Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]) * 10) ?? []
  const longest = across.sort((a, b) => b.length - a.length)[0]
  const figure = longest && figureOf(longest.figure.text)
  return figure ? inMetres(figure, figure.unit ?? reading.unit ?? 'm') : null
}
