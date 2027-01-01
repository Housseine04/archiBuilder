import { writtenHeights } from './contradictions'
import { elementName, list, metres, nounOf, of, quoted } from './french'
import type { Noun } from './french'
import type { Open } from './questions'
import { roofQuestion, roofValueName } from './roof'
import { contentsOf } from './shape'
import type { Element, Field, Id, Project, Question } from './types'
import { byId, clean, find, groupBy, known } from './values'

type Concern = Question['concerns'][number]
type Importance = Question['importance']
type Candidate = Question['candidates'][number]

interface Need {
  importance: Importance
  users: Concern[]
}

const UNITS = { m: ', en mètres', deg: ', en degrés', count: '' }

/** Every unknown value that the building needs, with one question for values that are answered together. */
export function missingValues(project: Project): Open[] {
  const globals = new Map<Id, Need>()
  const levels = new Map<Id, Need>()
  const assemblies = new Map<Id, Need>()
  const groups = new Map<string, { at: Field; members: Element[]; fields: Field[] }>()

  const need = (needs: Map<Id, Need>, id: Id, importance: Importance, user: Concern) => {
    const known = needs.get(id) ?? { importance, users: [] }
    known.importance = Math.min(known.importance, importance) as Importance
    if (known.users.at(-1)?.id !== user.id) known.users.push(user)
    needs.set(id, known)
  }

  for (const element of Object.values(project.elements).sort(byId)) {
    const user: Concern = { in: 'elements', id: element.id }
    const { refs, values } = contentsOf('elements', element)
    for (const ref of refs) {
      if (ref.in === 'levels') need(levels, ref.id, 1, user)
      if (ref.in === 'assemblies') need(assemblies, ref.id, 2, user)
    }
    for (const { at, param } of values) {
      if ('global' in param) need(globals, param.global, importanceOf(element, at), user)
      else if (param.status === 'unknown') {
        const key = groupOf(project, element, at)
        const group = groups.get(key) ?? { at, members: [], fields: [] }
        group.members.push(element)
        group.fields.push(at)
        groups.set(key, group)
      }
    }
  }
  for (const { id, level } of Object.values(project.storeys)) need(levels, level, 1, { in: 'storeys', id })
  for (const { id, measures } of Object.values(project.dimensions)) {
    if (measures.kind !== 'levels') continue
    for (const level of [measures.from, measures.to]) need(levels, level, 1, { in: 'dimensions', id })
  }

  const questions: Open[] = []

  for (const [id, { users }] of assemblies) {
    const assembly = find(project.assemblies, id)
    assembly?.layers.forEach((layer, i) => {
      const { thickness } = layer
      if ('global' in thickness) return need(globals, thickness.global, 2, { in: 'assemblies', id })
      if (thickness.status !== 'unknown') return
      questions.push(missing({
        id: `missing:assemblies:${id}:${i}`,
        importance: 2,
        text: `Quelle est l'épaisseur de la couche ${quoted(layer.name)} dans la composition ${quoted(assembly.name)}, en mètres ?`,
        concerns: [{ in: 'assemblies', id, field: ['layers', i, 'thickness'] }, ...users],
      }))
    })
  }

  for (const [id, { importance, users }] of globals) {
    const global = find(project.globals, id)
    if (global?.value.status !== 'unknown') continue
    questions.push(missing({
      id: `missing:globals:${id}`,
      importance,
      text: `Quelle est la valeur de ${quoted(global.name)}${UNITS[global.unit]} ?`,
      concerns: [{ in: 'globals', id, field: ['value'] }, ...users],
    }))
  }

  for (const [id, { users }] of levels) {
    const level = find(project.levels, id)
    if (level?.elevation.status !== 'unknown') continue
    questions.push(missing({
      id: `missing:levels:${id}`,
      importance: 1,
      text: `À quelle hauteur se trouve le niveau ${quoted(level.name)}, en mètres par rapport au niveau 0,00 ?`,
      candidates: elevationsFromHeights(project, id),
      concerns: [{ in: 'levels', id, field: ['elevation'] }, ...users],
    }))
  }

  for (const [key, { at, members, fields }] of groups) {
    const [first] = members
    if (!first) continue
    questions.push(missing({
      id: `missing:${key}`,
      importance: importanceOf(first, at),
      text: textFor(project, members, at),
      concerns: members.map(({ id }, i) => ({ in: 'elements', id, field: fields[i] ?? at })),
    }))
  }
  return [...groupBy(questions, ({ question }) => question.text).values()].flatMap((same) => (same.length === 1 ? same : same.map((open, i) => ({
    ...open, question: { ...open.question, text: `${open.question.text} (${i + 1} sur ${same.length})` },
  }))))
}

/** The answer goes to every place that `concerns` gives with a field. The other entries only use it. */
function missing(question: Omit<Question, 'kind' | 'candidates'> & { candidates?: Candidate[] }): Open {
  return {
    question: { candidates: [], ...question, kind: 'missing' },
    answer: (value) =>
      value === 'keep'
        ? { refused: "Cette valeur est inconnue : il n'y a rien à garder." }
        : { writes: question.concerns.flatMap(({ field, ...place }) => (field ? [{ ...place, field, value }] : [])), settle: [] },
  }
}

function importanceOf(element: Element, at: Field): Importance {
  if (at.at(-1) === 'offset') return 1
  return element.type === 'opening' || element.type === 'railing' ? 3 : 2
}

/** Values that say where or how one element is made are asked one by one. Sizes are asked once for all similar elements. */
function groupOf(project: Project, element: Element, at: Field): string {
  const [name] = at
  if (element.type === 'roof' && name !== 'slopes' && roofValueName(element, at)) return `elements:${element.id}:${at.join('.')}`
  if (name === 'position' || name === 'risers' || name === 'slopes') return `elements:${element.id}:${name}`
  const level = at.at(-1) === 'offset' ? `:${(element as unknown as Record<string, { level: Id }>)[String(name)]?.level}` : ''
  return `${similarTo(project, element).key}:${at.join('.')}${level}`
}

const STYLES = { bars: 'à barreaux', glass: 'en verre', solid: 'pleins' }

function similarTo(project: Project, element: Element): { key: string; word: Noun } {
  const word = nounOf(element)
  if (element.type === 'railing') {
    const style = element.style === 'solid' ? 'plein' : STYLES[element.style]
    return { key: `railing.${element.style}`, word: { one: `${word.one} ${style}`, many: `${word.many} ${STYLES[element.style]}` } }
  }
  if (element.type !== 'wall' && element.type !== 'opening') return { key: element.type, word }
  const wall = element.type === 'wall' ? element : find(project.elements, element.wall)
  const isExternal = wall?.type === 'wall' && wall.external
  const kind = element.type === 'wall' ? 'wall' : element.kind
  const side = `${isExternal ? 'extérieur' : 'intérieur'}${word.feminine ? 'e' : ''}`
  return {
    key: `${kind}.${isExternal ? 'external' : 'internal'}`,
    word: { ...word, one: `${word.one} ${side}`, many: `${word.many} ${side}s` },
  }
}

/** Without a name of its own, an element is told apart by what is said of a group, and an opening by its wall. */
function nameOf(project: Project, element: Element): string {
  if (element.name) return elementName(project, element)
  const { word } = similarTo(project, element)
  const wall = element.type === 'opening' ? find(project.elements, element.wall) : undefined
  return wall?.name
    ? `${word.feminine ? 'une' : 'un'} ${word.one} ${of(elementName(project, wall))}`
    : elementName(project, element, word)
}

const SIZES: Record<string, string> = {
  width: 'la largeur',
  height: 'la hauteur',
  sill: "la hauteur d'allège",
  thickness: "l'épaisseur de la paillasse",
  depth: 'la profondeur',
}

const ENDS: Record<string, string> = { base: 'le bas', top: 'le haut', from: 'le départ', to: "l'arrivée" }

function textFor(project: Project, members: Element[], at: Field): string {
  const [first] = members
  if (!first) return ''
  const name = nameOf(project, first)
  const [field] = at
  if (field === 'position') return `À quelle distance du début de son mur se trouve ${name}, en mètres ?`
  if (field === 'risers') return `Combien de contremarches compte ${name} ?`
  if (field === 'slopes') return `Quelle est la pente ${of(name)}, en degrés ?`
  if (first.type === 'roof' && roofValueName(first, at)) return roofQuestion(first, at, of(name))

  const storeys = list(Object.values(project.storeys)
    .filter((storey) => members.some((member) => member.storey === storey.id))
    .sort((a, b) => a.order - b.order)
    .map((storey) => quoted(storey.name)))
  const whose = members.length === 1
    ? of(name)
    : `des ${members.length} ${similarTo(project, first).word.many} (${storeys})`
  if (at.at(-1) === 'offset') {
    const level = (first as unknown as Record<string, { level: Id }>)[String(field)]?.level ?? ''
    return `Quel est le décalage entre le niveau ${quoted(find(project.levels, level)?.name ?? level)} et ${ENDS[String(field)]} ${whose}, en mètres ?`
  }
  const size = field === 'sill' && first.type === 'opening' && first.kind === 'door' ? 'la hauteur du seuil' : SIZES[String(field)]
  return `Quelle est ${size} ${whose}, en mètres ?`
}

/** Elevations that follow from a written height when the level at its other end is known. Above and below it, while their order is not known. */
function elevationsFromHeights(project: Project, level: Id): Candidate[] {
  const candidates = new Map<number, Candidate>()
  for (const { low, high, isOrderKnown, dimensions, choice } of writtenHeights(project)) {
    if (level !== low && level !== high) continue
    const other = find(project.levels, level === low ? high : low)
    const elevation = known(other?.elevation)
    if (!other || elevation === undefined) continue
    const heights = typeof choice === 'number' ? [choice] : dimensions.map((dimension) => dimension.value)
    for (const direction of isOrderKnown ? [level === high ? 1 : -1] : [1, -1]) {
      for (const height of heights) {
        const value = clean(elevation + direction * height)
        const label = `${metres(value)}, soit ${metres(height)} ${direction > 0 ? 'au-dessus' : 'au-dessous'} de ${quoted(other.name)}`
        candidates.set(value, { value, origin: { kind: 'calculated' }, label })
      }
    }
  }
  return [...candidates.values()].sort((a, b) => a.value - b.value)
}
