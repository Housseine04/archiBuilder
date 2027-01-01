import { capital, elementName, quoted } from './french'
import { asked } from './open'
import type { Open } from './open'
import type { Id, LayerRole, Project } from './types'
import { byId, find } from './values'

const ROLES: ReadonlyArray<[LayerRole, string]> = [['structure', 'Structure porteuse'], ['insulation', 'Isolant'], ['cavity', "Lame d'air"], ['finish', 'Finition']]

/** What was seen on a sheet without being understood, and that no figure answers. */
export function unexplained(project: Project): Open[] {
  const users = new Map<Id, Id[]>()
  const elements = Object.values(project.elements).sort(byId)
  for (const element of elements) {
    for (const assembly of ['assembly' in element ? element.assembly : undefined, element.type === 'wall' ? element.upper?.assembly : undefined]) {
      if (assembly !== undefined) users.set(assembly, [...(users.get(assembly) ?? []), element.id])
    }
  }
  return [
    ...[...users].flatMap(([id, ids]) => layerRoles(project, id, ids)),
    ...elements.flatMap((element): Open[] => {
      if (element.type !== 'footing' || !element.extent) return []
      const name = elementName(project, element)
      const drawn = { refused: 'Aucun nombre ne répond à cette question : dessinez le contour complet, ou gardez celui qui est dessiné.' }
      return [asked({
        id: `drawing:elements:${element.id}:extent`, kind: 'drawing', importance: 2, concerns: [{ in: 'elements', id: element.id, field: ['outline'] }],
        text: `${capital(name)} n'est dessinée que là où les feuilles la montrent. Jusqu'où va-t-elle ?`,
      }, [], {
        other: (value) => [{ value, origin: { kind: 'architect' }, label: '', writes: [], problem: drawn.refused }],
        keep: { writes: [{ in: 'elements', id: element.id, field: ['extent'], to: undefined }], settle: [] },
      })]
    }),
  ]
}

function layerRoles(project: Project, id: Id, users: readonly Id[]): Open[] {
  const assembly = find(project.assemblies, id)
  return assembly?.layers.flatMap(({ name, role }, i): Open[] => (role !== 'unknown' ? [] : [asked({
    id: `role:${id}:${i}`, kind: 'choice', importance: 2,
    text: `À quoi sert la couche ${quoted(name)} dans la composition ${quoted(assembly.name)} ?`,
    concerns: [{ in: 'assemblies', id, field: ['layers', i, 'role'] }, ...users.map((user) => ({ in: 'elements' as const, id: user }))],
  }, ROLES.map(([to, label], k) => ({
    value: k + 1, origin: { kind: 'architect' }, label, writes: [{ in: 'assemblies', id, field: ['layers', i, 'role'], to }],
  })), { other: () => [], keep: { refused: 'Le rôle de cette couche est inconnu : choisissez-en un.' } })])) ?? []
}
