import type { Element, ElementType, Project, Value } from '../core/types'
import { find } from '../core/values'
import { lastOf } from './heights'
import type { Scene } from './scene'
import type { Choices } from './types'

const UNKNOWN: Value = { status: 'unknown' }

/** Nothing is chosen yet: every figure is a question. */
export const NO_CHOICES: Choices = {
  wall: null, slab: null, roof: null, stair: null, item: null,
  opening: { kind: 'window', width: UNKNOWN, height: UNKNOWN, sill: UNKNOWN },
  railing: { height: UNKNOWN, style: 'bars' },
  pillar: { width: UNKNOWN, depth: UNKNOWN },
  footing: { depth: UNKNOWN },
  room: { name: '', use: 'interior' },
}

type Of<T extends ElementType> = Extract<Element, { type: T }>

/** What the architect gave last on this storey is offered again, where nothing was chosen yet. */
export function offered(scene: Scene, choices: Choices): Choices {
  const from = <T extends ElementType, C>(type: T, choice: (last: Of<T>) => C): C | undefined => {
    const last = lastOf(scene, type)
    return last && choice(last)
  }
  const offers: Partial<Choices> = {
    wall: from('wall', ({ assembly, line, external, base, top }) => ({ assembly, line, external, base, top })),
    opening: from('opening', ({ kind, width, height, sill, leaf, panels }) => ({ kind, width, height, sill, ...(leaf && { leaf }), ...(panels && { panels }) })),
    // A choice has no distance from its level: one that had some is not offered at another height.
    slab: from('slab', ({ assembly, top }) => (top.offset ? undefined : { assembly, level: top.level })),
    roof: from('roof', ({ assembly, top, slopes }) => {
      const slope = Object.values(slopes).findLast((one): one is Value => 'status' in one && one.status === 'confirmed')
      return top.offset ? undefined : { assembly, level: top.level, ...(slope && { slope }) }
    }),
    stair: from('stair', ({ width, risers, thickness, from, to, corners = 'steps' }) => ({ width, risers, thickness, from, to, corners })),
    railing: from('railing', ({ height, style }) => ({ height, style })),
    footing: from('footing', ({ depth }) => ({ depth })),
  }
  const untouched = Object.entries(offers).filter(([tool, offer]) => offer !== undefined && choices[tool as keyof Choices] === NO_CHOICES[tool as keyof Choices])
  return { ...choices, ...Object.fromEntries(untouched) }
}

/** Forgets the choices that rest on something that the project no longer has. */
export function stillValid(project: Project, choices: Choices): Choices {
  const isThere = (choice: unknown): boolean => {
    if (typeof choice !== 'object' || choice === null) return true
    const { assembly, level, global } = choice as { assembly?: string; level?: string; global?: string }
    const isKnown = (assembly === undefined || find(project.assemblies, assembly) !== undefined)
      && (level === undefined || find(project.levels, level) !== undefined) && (global === undefined || find(project.globals, global) !== undefined)
    return isKnown && Object.values(choice).every(isThere)
  }
  const gone = Object.keys(choices).filter((tool) => !isThere(choices[tool as keyof Choices])) as Array<keyof Choices>
  return gone.length === 0 ? choices : { ...choices, ...Object.fromEntries(gone.map((tool) => [tool, NO_CHOICES[tool]])) }
}
