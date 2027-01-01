import type { Id, Project, Roof, RoofDormer, RoofOpening } from '../../core/types'
import { UNKNOWN } from './changes'

export const KINDS = { window: 'Fenêtre de toit', dormer: 'Lucarne' } as const

/** "Lucarne Nord", or "Lucarne 2" when it has no name: the second one of the list. */
export function titleOf(roof: Roof, { id, kind, name }: RoofOpening): string {
  return name ? name : `${KINDS[kind]} ${(roof.openings ?? []).filter((one) => one.kind === kind).findIndex((one) => one.id === id) + 1}`
}

/** A new opening in a slope. Its place is not known. It has the sizes of the last one of its kind, when there is one. */
export function newOpening(project: Project, kind: RoofOpening['kind'], id: Id, side: number): RoofOpening {
  const place = { id, side, position: UNKNOWN, up: UNKNOWN }
  const last = Object.values(project.elements).flatMap((one) => (one.type === 'roof' ? one.openings ?? [] : [])).findLast((one) => one.kind === kind)
  if (kind === 'window') return { ...place, kind, width: last?.width ?? UNKNOWN, length: last?.kind === 'window' ? last.length : UNKNOWN }
  const { width = UNKNOWN, height = UNKNOWN, walls = UNKNOWN, slopes = {}, overhang } = last?.kind === 'dormer' ? last : {}
  return { ...place, kind, width, height, walls, slopes, ...(overhang && { overhang }) }
}

export const DORMER_ROOFS = [
  { value: 'flat', name: 'Toit plat' }, { value: 'front', name: 'Rampante' }, { value: 'sides', name: 'Jacobine' }, { value: 'hipped', name: 'Capucine' },
] as const
export type DormerRoof = (typeof DORMER_ROOFS)[number]['value']

export const dormerRoofOf = ({ slopes: { front, sides } }: RoofDormer): DormerRoof => (front && sides ? 'hipped' : front ? 'front' : sides ? 'sides' : 'flat')

/** The slopes that this roof needs. Those that were given stay, and the front of a hipped one starts as its sides are. */
export function slopesFor(next: DormerRoof, { front, sides }: RoofDormer['slopes']): RoofDormer['slopes'] {
  switch (next) {
    case 'flat': return {}
    case 'front': return { front: front ?? UNKNOWN }
    case 'sides': return { sides: sides ?? UNKNOWN }
    case 'hipped': return { front: front ?? sides ?? UNKNOWN, sides: sides ?? UNKNOWN }
  }
}
