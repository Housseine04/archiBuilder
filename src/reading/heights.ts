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

/** Two floors closer to each other than this are the halves of a split level: one cannot be the ceiling of the other. In metres. */
const HALF = 2

/** One unknown height for everything that needs it. */
const sharing = (project: Project, commands: Command[]) => (name: string, text: string) => {
  const id = sharedId(name)
  if (!find(project.globals, id)) commands.push({ do: 'add', to: 'globals', entry: { id, name: text, unit: 'm', value: UNKNOWN } })
  return { global: id }
}

export function topsOf(project: Project, storey: Storey): Tops {
  const above = levelAbove(project, storey)
  const commands: Command[] = []
  const shared = sharing(project, commands)
  if (!above) {
    const top: Height = { level: storey.level, offset: shared(`height-${storey.id}`, `Hauteur des murs, ${storey.name}`) }
    return { facade: top, inside: top, commands }
  }
  const walls = Object.values(project.elements).filter((element): element is Wall => element.type === 'wall' && !element.external)
  const there = walls.find(({ top }) => top.level === above.level && top.offset)?.top.offset
  const offset = there ?? (above.isStorey ? shared(UNDER.floor, 'Dessous des planchers') : shared(UNDER.roof, 'Dessous de la toiture'))
  return { facade: { level: above.level }, inside: { level: above.level, offset }, commands }
}

/** Where a roof starts to rise: at the level where the building ends, or else at a height that is asked for. */
export function eavesOf(project: Project, storey: Storey): { top: Height; commands: Command[] } {
  const above = levelAbove(project, storey)
  if (above && !above.isStorey) return { top: { level: above.level }, commands: [] }
  const commands: Command[] = []
  return { top: { level: storey.level, offset: sharing(project, commands)(`eaves-${storey.id}`, `Hauteur des rives du toit, ${storey.name}`) }, commands }
}

/** The storeys over one, from the lowest one: by their heights, or by their order while a height is not known. */
export function storeysOver({ storeys, levels }: Project, { id, order, level }: Storey): Array<{ storey: Storey; rise: number | undefined }> {
  const from = known(find(levels, level)?.elevation)
  return Object.values(storeys).flatMap((storey) => {
    const to = known(find(levels, storey.level)?.elevation)
    const rise = from === undefined || to === undefined ? undefined : to - from
    return storey.id !== id && (rise === undefined ? storey.order > order : rise > 0) ? [{ storey, rise }] : []
  }).sort((a, b) => (a.rise !== undefined && b.rise !== undefined ? a.rise - b.rise : a.storey.order - b.storey.order))
}

/** Whether a stair between two floors climbs half a storey only. */
export const isHalf = (rise: number | undefined) => rise !== undefined && rise < HALF
const UNDER = { floor: 'under-floor', roof: 'under-roof' }

/** The shared value that says how far under a level the walls stop. */
export const undersideOf = (kind: keyof typeof UNDER): Id => sharedId(UNDER[kind])

export const isUnderside = (global: Id) => global === undersideOf('floor') || global === undersideOf('roof')

/** The floor of the next storey, or the level where the building ends. */
export function levelAbove(project: Project, storey: Storey): { level: Id; isStorey: boolean } | null {
  const { storeys, levels } = project
  const { level } = storey
  const next = storeysOver(project, storey).find(({ rise }) => !isHalf(rise))?.storey
  if (next) return { level: next.level, isStorey: true }
  const floors = new Set(Object.values(storeys).map((one) => one.level))
  const from = known(find(levels, level)?.elevation)
  const others = Object.values(levels).filter(({ id, elevation }) => !floors.has(id) && (known(elevation) ?? Infinity) > (from ?? -Infinity))
  others.sort((a, b) => (known(a.elevation) ?? Infinity) - (known(b.elevation) ?? Infinity))
  return others[0] ? { level: others[0].id, isStorey: false } : null
}
