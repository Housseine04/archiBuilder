import { holderOf } from './ends'
import { distance, metres, quoted } from './french'
import type { Line, Way } from './lines'
import { depthOf } from './solids'
import type { Bound, Project } from './types'
import { clean, differ, find, given, resolve } from './values'
import { withWrites } from './writes'

/** Whether two places are the two faces of one thing that is made of layers. */
export function areFacesOfOne(project: Project, a: Bound, b: Bound): boolean {
  if (a.kind === 'level' || b.kind === 'level' || holderOf(a) !== holderOf(b)) return false
  const element = find(project.elements, holderOf(a))
  if (element?.type === 'wall') return a.kind === 'wall' && b.kind === 'wall' && !a.end && !b.end
  return element?.type === 'slab' || element?.type === 'roof' ? a.kind !== 'point' : false
}

/** A thickness does not come from a place: one of the layers takes the difference, wherever its composition is used. */
export function layerWays(project: Project, { bounds: [a, b, ...others], lengths: [now] }: Line, [length]: readonly number[]): Way[] | { problem: string } | undefined {
  if (!a || !b || others.length > 0 || now === undefined || length === undefined || !areFacesOfOne(project, a, b)) return undefined
  const element = a.kind === 'level' ? undefined : find(project.elements, holderOf(a))
  const assembly = element && 'assembly' in element ? find(project.assemblies, element.assembly) : undefined
  if (!assembly) return undefined
  const by = clean(length - now)
  if (by === 0) return [{ writes: [], text: '', moves: [] }]
  const users = Object.values(project.elements).filter((one) => 'assembly' in one && one.assembly === assembly.id).map(({ id }) => id)
  const where = users.length > 1 ? `, dans les ${users.length} éléments de cette composition` : ''
  const ways = assembly.layers.flatMap(({ name, thickness }, i): Way[] => {
    const before = resolve(project, thickness)
    const after = before === undefined ? 0 : clean(before + by)
    if (before === undefined || after <= 0) return []
    const to = given(after)
    // What follows a global value goes on following it.
    const global = 'global' in thickness ? find(project.globals, thickness.global) : undefined
    return global ? [{
      writes: [{ in: 'globals', id: global.id, field: ['value'], to }],
      text: `${quoted(global.name)} passe de ${metres(before)} à ${metres(after)}, partout où cette valeur sert`, moves: users,
    }] : [{
      writes: [{ in: 'assemblies', id: assembly.id, field: ['layers', i, 'thickness'], to }],
      text: `la couche ${quoted(name)} ${by > 0 ? 'gagne' : 'perd'} ${distance(by)} (${metres(after)})${where}`, moves: users,
    }]
  }).filter(({ writes }) => !differ(depthOf(withWrites(project, writes), { assembly: assembly.id }) ?? 0, length, 0))
  return ways.length > 0 ? ways : { problem: "aucune de ses couches ne peut prendre cette différence" }
}
