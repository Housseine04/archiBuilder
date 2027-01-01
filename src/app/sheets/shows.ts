import type { Project, Sheet } from '../../core/types'
import { find } from '../../core/values'
import { isSloped } from '../../shapes/roofs'

/** What a sheet can show, as one list: the roofs and the storeys from the top, the sections, the façades. */

type Shows = Sheet['shows']

export interface Option {
  value: string
  name: string
  group: string
}

export function optionsOf(project: Project): Option[] {
  const storeys = Object.values(project.storeys).sort((a, b) => b.order - a.order)
  const hasRoofs = Object.values(project.elements).some((element) => element.type === 'roof' && isSloped(element)) || Object.values(project.sheets).some(({ shows }) => shows.kind === 'roof')
  return [
    ...(hasRoofs ? [{ value: 'roof', name: 'Plan de toiture', group: 'Plans' }] : []),
    ...storeys.map(({ id, name }) => ({ value: `plan:${id}`, name: /^plan\b/i.test(name) ? name : `Plan ${name}`, group: 'Plans' })),
    ...Object.values(project.sections).map(({ id, name }) => ({ value: `section:${id}`, name: /^coupe\b/i.test(name) ? name : `Coupe ${name}`, group: 'Coupes' })),
    ...Object.values(project.elevations).map(({ id, name }) => ({ value: `elevation:${id}`, name, group: 'Façades' })),
  ]
}

/** Null when nothing was said yet. */
export function valueOf(shows: Shows): string | null {
  switch (shows.kind) {
    case 'plan': return `plan:${shows.storey}`
    case 'roof': return 'roof'
    case 'section': return `section:${shows.section}`
    case 'elevation': return `elevation:${shows.side}`
    case 'unknown': return null
  }
}

export function showsOf(value: string | null): Shows {
  const [kind, ...rest] = (value ?? '').split(':')
  const id = rest.join(':')
  return kind === 'plan' ? { kind, storey: id } : kind === 'roof' ? { kind } : kind === 'section' ? { kind, section: id } : kind === 'elevation' ? { kind, side: id } : { kind: 'unknown' }
}

export function nameOf(project: Project, shows: Shows): string {
  const value = valueOf(shows)
  return optionsOf(project).find((option) => option.value === value)?.name ?? 'À préciser'
}

/** The storey that a sheet shows, when it is a plan. */
export const storeyOf = (project: Project, { shows }: Sheet) => (shows.kind === 'plan' ? find(project.storeys, shows.storey) ?? null : null)
