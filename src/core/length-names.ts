import { holderOf } from './ends'
import { entryName, of, quoted } from './french'
import { isUpright } from './tie'
import type { Bound, Project } from './types'
import { find } from './values'

/** "la hauteur" and "entre « RDC » et « R+1 »". All these nouns are feminine. */
export interface LengthName {
  noun: 'hauteur' | 'largeur' | 'longueur' | 'épaisseur' | 'profondeur' | 'distance'
  rest: string
}

/** What is measured from one place to another. */
export function lengthName(project: Project, [a, b]: readonly [Bound, Bound]): LengthName {
  if (a.kind === 'level' || b.kind === 'level' || holderOf(a) !== holderOf(b)) {
    if (a.kind === 'level' && b.kind === 'level') return { noun: 'hauteur', rest: `entre ${levelName(project, a.level)} et ${levelName(project, b.level)}` }
    return { noun: isUpright(a) ? 'hauteur' : 'distance', rest: `entre ${placeName(project, a)} et ${placeName(project, b)}` }
  }
  const element = find(project.elements, holderOf(a))
  const name = of(entryName(project, 'elements', holderOf(a)))
  if (a.kind === 'opening' && b.kind === 'opening') return { noun: a.edge === 'start' || a.edge === 'end' ? 'largeur' : 'hauteur', rest: name }
  if (a.kind === 'wall' && b.kind === 'wall') return a.end || b.end ? { noun: 'longueur', rest: name } : { noun: 'épaisseur', rest: name }
  if (a.kind === 'point' || b.kind === 'point') return { noun: 'longueur', rest: element && 'path' in element ? name : `d'un côté ${name}` }
  const isFlat = element?.type === 'slab' || element?.type === 'roof'
  return { noun: isFlat ? 'épaisseur' : element?.type === 'footing' ? 'profondeur' : 'hauteur', rest: name }
}

const levelName = (project: Project, id: string) => quoted(find(project.levels, id)?.name ?? id)

function placeName(project: Project, bound: Bound): string {
  if (bound.kind === 'level') return `le niveau ${levelName(project, bound.level)}`
  const name = entryName(project, 'elements', holderOf(bound))
  switch (bound.kind) {
    case 'wall': return name
    case 'point': return `un angle ${of(name)}`
    case 'opening': return bound.edge === 'sill' ? `le bas ${of(name)}` : bound.edge === 'head' ? `le haut ${of(name)}` : name
    case 'top': return `le haut ${of(name)}`
    case 'bottom': return `le bas ${of(name)}`
    case 'ridge': return `le faîte ${of(name)}`
  }
}
