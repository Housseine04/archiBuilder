import { figuresOf } from './found'
import type { Wanted } from './found'
import { quoted } from './french'
import { RULES } from './check'
import { landValues } from './land-values'
import { memo } from './memo'
import { contentsOf } from './shape'
import { groupOf } from './similar'
import type { Element, Field, GlobalValue, Id, Project, Question, Value } from './types'
import { byId, find } from './values'
import { askFor, wordsFor } from './value-names'

type Concern = Question['concerns'][number]
type Importance = Question['importance']

interface Need {
  importance: Importance
  users: Concern[]
}

interface Group {
  key: string
  value: Value
  unit: GlobalValue['unit']
  at: Field
  members: Element[]
  fields: Field[]
}

/** An unknown value, or one that was found several times. */
const isOfInterest = (value: Value) => value.status === 'unknown' || (value.status === 'proposed' && (value.candidates?.length ?? 0) > 0)

const kept = memo<Project, readonly Wanted[]>()

/** Every value that the building uses and that may be asked for. Those that are answered together are put together. */
export const wantedValues = (project: Project): readonly Wanted[] => kept(project, [], () => wantedOf(project))

function wantedOf(project: Project): Wanted[] {
  const [globals, levels, assemblies] = [new Map<Id, Need>(), new Map<Id, Need>(), new Map<Id, Need>()]
  const groups = new Map<string, Group>()

  const need = (needs: Map<Id, Need>, id: Id, importance: Importance, user?: Concern) => {
    const known = needs.get(id) ?? { importance, users: [] }
    known.importance = Math.min(known.importance, importance) as Importance
    if (user && known.users.at(-1)?.id !== user.id) known.users.push(user)
    needs.set(id, known)
  }

  for (const element of Object.values(project.elements).sort(byId)) {
    const user: Concern = { in: 'elements', id: element.id }
    const { refs, values } = contentsOf('elements', element)
    for (const ref of refs) {
      if (ref.in === 'levels') need(levels, ref.id, 1, user)
      if (ref.in === 'assemblies') need(assemblies, ref.id, 2, user)
    }
    for (const { at, param, rule } of values) {
      if ('global' in param) need(globals, param.global, importanceOf(element, at), user)
      else if (isOfInterest(param)) {
        const key = groupOf(project, element, at)
        const same = key + figuresOf(param)
        const group = groups.get(same) ?? { key, value: param, unit: RULES[rule].unit, at, members: [], fields: [] }
        group.members.push(element)
        group.fields.push(at)
        groups.set(same, group)
      }
    }
  }
  for (const { id, level } of Object.values(project.storeys)) need(levels, level, 1, { in: 'storeys', id })
  for (const { id, measures } of Object.values(project.dimensions)) {
    if (measures.kind !== 'levels') continue
    for (const level of [measures.from, measures.to]) need(levels, level, 1, { in: 'dimensions', id })
  }
  const land = landValues(project)
  for (const level of land.levels) need(levels, level, 1)

  const wanted: Wanted[] = [...land.wanted]
  for (const [id, { users }] of assemblies) {
    const assembly = find(project.assemblies, id)
    assembly?.layers.forEach(({ name, thickness }, i) => {
      if ('global' in thickness) return need(globals, thickness.global, 2, { in: 'assemblies', id })
      const words = `l'épaisseur de la couche ${quoted(name)} dans la composition ${quoted(assembly.name)}`
      wanted.push({
        id: `missing:assemblies:${id}:${i}`, importance: 2, value: thickness, unit: 'm', users,
        words: { name: words, question: askFor(words, 'm') }, places: [{ in: 'assemblies', id, field: ['layers', i, 'thickness'] }],
      })
    })
  }
  for (const global of land.globals) need(globals, global, 2)
  for (const [id, { importance, users }] of globals) {
    const global = find(project.globals, id)
    if (!global) continue
    wanted.push({
      id: `missing:globals:${id}`, importance, value: global.value, unit: global.unit, users,
      words: { name: quoted(global.name), question: askFor(`la valeur de ${quoted(global.name)}`, global.unit) }, places: [{ in: 'globals', id, field: ['value'] }],
    })
  }
  for (const [id, { users }] of levels) {
    const level = find(project.levels, id)
    if (!level) continue
    wanted.push({
      id: `missing:levels:${id}`, importance: 1, value: level.elevation, unit: 'm', users, places: [{ in: 'levels', id, field: ['elevation'] }],
      words: {
        name: `la hauteur du niveau ${quoted(level.name)}`,
        question: `À quelle hauteur se trouve le niveau ${quoted(level.name)}, en mètres par rapport au niveau 0,00 ?`,
      },
    })
  }
  for (const { key, value, unit, at, members, fields } of groups.values()) {
    wanted.push({
      id: `missing:${key}`, importance: importanceOf(members[0]!, at), value, unit, users: [], words: wordsFor(project, members, fields, unit),
      places: members.map(({ id }, i) => ({ in: 'elements', id, field: fields[i]! })),
    })
  }
  return wanted.filter(({ value }) => isOfInterest(value))
}

function importanceOf(element: Element, at: Field): Importance {
  if (at.at(-1) === 'offset') return 1
  return element.type === 'opening' || element.type === 'railing' ? 3 : 2
}
