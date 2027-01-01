import type { Element, ElementType, Id, Opening, Project, Value, Wall } from '../core/types'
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

const openingAs = ({ kind, width, height, sill, leaf, panels }: Of<'opening'>): Choices['opening'] => ({ kind, width, height, sill, ...(leaf && { leaf }), ...(panels && { panels }) })

/** Another composition: the line and the mark of an external wall are those of the last wall that has it, and never those of another kind of wall. */
export function ofAssembly(project: Project, storey: Id, { base, top }: Pick<Wall, 'base' | 'top'>, assembly: Id): NonNullable<Choices['wall']> {
  const same = Object.values(project.elements).filter((element): element is Of<'wall'> => element.type === 'wall' && element.assembly === assembly)
  const { line, external } = same.findLast((one) => one.storey === storey) ?? same.at(-1) ?? { line: 'centre', external: false }
  return { assembly, line, external, base, top }
}

/** Another kind of opening, with what was given for it last: in hand, on the storey, or else anywhere. What was given for one kind says nothing about another one. */
export function ofKind(project: Project, storey: Id, { opening, openings }: Choices, kind: Opening['kind']): Pick<Choices, 'opening' | 'openings'> {
  const same = Object.values(project.elements).filter((element): element is Of<'opening'> => element.type === 'opening' && element.kind === kind)
  const last = same.findLast((one) => one.storey === storey) ?? same.at(-1)
  return {
    opening: openings?.[kind] ?? (last ? openingAs(last) : { kind, width: UNKNOWN, height: UNKNOWN, sill: UNKNOWN }),
    openings: { ...openings, [opening.kind]: opening },
  }
}

/** What the architect gave last on this storey is offered again, where nothing was chosen yet. */
export function offered(scene: Scene, choices: Choices): Choices {
  const from = <T extends ElementType, C>(type: T, choice: (last: Of<T>) => C): C | undefined => {
    const last = lastOf(scene, type)
    return last && choice(last)
  }
  const offers: Partial<Choices> = {
    wall: from('wall', ({ assembly, line, external, base, top }) => ({ assembly, line, external, base, top })),
    opening: from('opening', openingAs),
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
