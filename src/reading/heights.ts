import type { Command, Height, Id, Project, Storey, Wall } from '../core/types'
import { find, known } from '../core/values'
import { sharedId } from './ids'
import { UNKNOWN } from './values'

/** Where the walls of a storey stop. A plan does not say it: what is not known is one question for all of them. */
export interface Tops {
  facade: Height
  inside: Height
  commands: Command[]
}

export function topsOf(project: Project, storey: Storey): Tops {
  const above = levelAbove(project, storey)
  const commands: Command[] = []
  const shared = (name: string, text: string) => {
    const id = sharedId(name)
    if (!find(project.globals, id)) commands.push({ do: 'add', to: 'globals', entry: { id, name: text, unit: 'm', value: UNKNOWN } })
    return { global: id }
  }
  if (!above) {
    const top: Height = { level: storey.level, offset: shared(`height-${storey.id}`, `Hauteur des murs, ${storey.name}`) }
    return { facade: top, inside: top, commands }
  }
  const walls = Object.values(project.elements).filter((element): element is Wall => element.type === 'wall' && !element.external)
  const there = walls.find(({ top }) => top.level === above.level && top.offset)?.top.offset
  const offset = there ?? (above.isStorey ? shared(UNDER.floor, 'Dessous des planchers') : shared(UNDER.roof, 'Dessous de la toiture'))
  return { facade: { level: above.level }, inside: { level: above.level, offset }, commands }
}

const UNDER = { floor: 'under-floor', roof: 'under-roof' }

/** The shared value that says how far under a level the walls stop. */
export const undersideOf = (kind: keyof typeof UNDER): Id => sharedId(UNDER[kind])

export const isUnderside = (global: Id) => global === undersideOf('floor') || global === undersideOf('roof')

/** The floor of the next storey, or the level where the building ends. */
export function levelAbove({ storeys, levels }: Project, { order, level }: Storey): { level: Id; isStorey: boolean } | null {
  const next = Object.values(storeys).filter((one) => one.order > order).sort((a, b) => a.order - b.order)[0]
  if (next) return { level: next.level, isStorey: true }
  const floors = new Set(Object.values(storeys).map((one) => one.level))
  const from = known(find(levels, level)?.elevation)
  const others = Object.values(levels).filter(({ id, elevation }) => !floors.has(id) && (known(elevation) ?? Infinity) > (from ?? -Infinity))
  others.sort((a, b) => (known(a.elevation) ?? Infinity) - (known(b.elevation) ?? Infinity))
  return others[0] ? { level: others[0].id, isStorey: false } : null
}
