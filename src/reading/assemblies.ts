import type { Assembly, Command, Id, Project, Value, Wall } from '../core/types'
import { find, known } from '../core/values'
import { assemblyThickness } from '../plan'
import { sharedId } from './ids'
import type { Of } from './types'
import { said, UNKNOWN, written, type Source } from './values'

type Role = Of<'wall'>['role']

/** How the compositions of a project are recognised, and what a new one is called. */
const ROLES: Record<Role, { name: string; words: RegExp; isUsed(wall: Wall): boolean }> = {
  external: { name: 'Mur extérieur', words: /ext[ée]rieur|fa[çc]ade/i, isUsed: ({ external }) => external },
  bearing: { name: 'Mur porteur', words: /porteur|refend/i, isUsed: () => false },
  partition: { name: 'Cloison', words: /cloison/i, isUsed: () => false },
}
/** Two figures this close are the same thickness, in metres. */
const SAME = 0.004

/** The composition of a wall that was read: one of the project when it fits, or a new one whose layers are still to be given. */
export function assemblyFor(project: Project, source: Source, wall: Of<'wall'>): { id: Id; commands: Command[] } {
  const { name, words, isUsed } = ROLES[wall.role]
  const used = new Set(Object.values(project.elements).flatMap((element) => (element.type === 'wall' && isUsed(element) ? [element.assembly] : [])))
  const candidates = Object.values(project.assemblies).filter((assembly) => words.test(assembly.name) || used.has(assembly.id))
  const thickness = written(source, said(wall, 'thickness'), wall.at, wall.certainty)
  const wanted = known(thickness)
  const isOpen = ({ id, layers }: Assembly) => layers.length === 1 && assemblyThickness(project, id) === undefined
  if (wanted === undefined) {
    const there = candidates.find(isOpen) ?? (candidates.length === 1 ? candidates[0] : undefined)
    return there ? { id: there.id, commands: [] } : created(project, sharedId(wall.role), name, thickness)
  }
  const same = candidates.find(({ id }) => Math.abs((assemblyThickness(project, id) ?? Infinity) - wanted) <= SAME)
  if (same) return { id: same.id, commands: [] }
  const open = candidates.find((assembly) => isOpen(assembly) && (assembly.layers[0]!.thickness as Value).status === 'unknown')
  if (open) return { id: open.id, commands: [{ do: 'set', in: 'assemblies', id: open.id, field: ['layers', 0, 'thickness'], to: thickness }] }
  return created(project, sharedId(`${wall.role}-${Math.round(wanted * 1000)}`), `${name} de ${`${Math.round(wanted * 1000) / 10}`.replace('.', ',')} cm`, thickness)
}

/** What a floor and a roof are called, and how their compositions are recognised. */
export const PLATES = { slab: { name: 'Plancher', words: /plancher|dalle/i }, roof: { name: 'Toiture', words: /toit|couverture/i } }

/** What a floor or a roof is made of: the one composition of the project that is called so, or a new one whose layers are still to be given. */
export function plateAssembly(project: Project, kind: keyof typeof PLATES): { id: Id; commands: Command[] } {
  const { name, words } = PLATES[kind]
  const there = Object.values(project.assemblies).filter((assembly) => words.test(assembly.name))
  return there.length === 1 ? { id: there[0]!.id, commands: [] } : created(project, sharedId(kind), name)
}

function created(project: Project, id: Id, name: string, thickness: Value = UNKNOWN): { id: Id; commands: Command[] } {
  if (find(project.assemblies, id)) return { id, commands: [] }
  return { id, commands: [{ do: 'add', to: 'assemblies', entry: { id, name, layers: [{ name, role: 'structure', thickness }] } }] }
}
