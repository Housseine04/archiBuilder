import { apply } from '../../core'
import { RULES, type Rule } from '../../core/check'
import { capital } from '../../core/french'
import type { Command, DrawingStyle, Id, Param, Project } from '../../core/types'
import { find } from '../../core/values'
import { startProject } from '../../edit/start'
import type { StartAnswers } from '../../edit/types'
import { keptFrom, tidied } from '../plans/styles'
import { given } from '../sharing'
import { draftOf, settingsOf, type SettingsDraft } from './settings-fields'

type Use = StartAnswers['assemblies'][number]['use']

/** The compositions that a project starts with. Their thickness is asked, never filled in. */
export const USES: ReadonlyArray<{ use: Use; name: string }> = [
  { use: 'external-wall', name: 'Mur extérieur' }, { use: 'bearing-wall', name: 'Mur porteur' }, { use: 'partition', name: 'Cloison' }, { use: 'floor', name: 'Plancher' }, { use: 'roof', name: 'Toiture' },
]

/** What was answered so far. Null means « plus tard ». */
export interface StartDraft {
  name: string
  /** Storeys from the ground floor up, and below it. */
  above: number | null
  below: number | null
  heights: 'one' | 'each' | 'later'
  /** For every storey. */
  height: number | null
  /** What was said of one storey, by its order. */
  own: Readonly<Record<number, { name?: string; height?: number | null }>>
  thicknesses: Readonly<Record<Use, number | null>>
  settings: SettingsDraft
}

export const emptyDraft = (settings: Project['settings']): StartDraft => ({
  name: '', above: null, below: null, heights: 'later', height: null, own: {},
  thicknesses: { 'external-wall': null, 'bearing-wall': null, partition: null, floor: null, roof: null },
  settings: draftOf(settings),
})

/** Why a figure cannot be taken, as soon as it is typed, or null. */
export function problemOf(rule: Rule, value: number): string | null {
  const problem = RULES[rule].problem(value)
  return problem ? `${capital(problem)}.` : null
}

/** "RDC", "R+1", "R-1". */
export const storeyName = (order: number) => (order === 0 ? 'RDC' : order > 0 ? `R+${order}` : `R${order}`)

/** "3 étages et 1 sous-sol". */
export function storeysText(storeys: ReadonlyArray<{ order: number }>): string {
  const below = storeys.filter(({ order }) => order < 0).length
  const counts = [[storeys.length - below, 'étage'], [below, 'sous-sol']] as const
  return counts.flatMap(([count, noun]) => (count > 0 ? [`${count} ${noun}${count > 1 ? 's' : ''}`] : [])).join(' et ') || "Pas encore d'étage"
}

const valueOf = (value: number | null) => (value === null ? ({ status: 'unknown' } as const) : given(value))

/** From the lowest to the highest. */
export function floorsOf({ above, below, heights, height, own }: StartDraft): Array<{ name: string; order: number; height: number | null }> {
  const lowest = -(below ?? 0)
  return Array.from({ length: (above ?? 0) - lowest }, (_, i) => {
    const order = lowest + i
    const { name, height: ownHeight = null } = own[order] ?? {}
    return { order, name: name ?? storeyName(order), height: heights === 'one' ? height : heights === 'each' ? ownHeight : null }
  })
}

/** Creates the project, with the compositions, the finishes and the drawing style of an earlier one when there is one. `style` is the one that the architect keeps. Or gives the reason in French. */
export function started(id: Id, draft: StartDraft, earlier: Project | null, style?: DrawingStyle): Project | string {
  const settings = settingsOf(draft.settings, { north: { status: 'unknown' }, location: null })
  if (typeof settings === 'string') return settings
  const name = draft.name.trim()
  const { titleBlock } = settings
  const project = startProject(id, {
    ...settings, name,
    titleBlock: titleBlock && { ...titleBlock, project: titleBlock.project || name },
    storeys: floorsOf(draft).map((floor) => ({ ...floor, height: valueOf(floor.height) })),
    assemblies: earlier ? [] : USES.map(({ use, name }) => ({ use, name, thickness: valueOf(draft.thicknesses[use]) })),
    finishes: [],
  })
  if (typeof project === 'string') return project
  const drawn = earlier ? earlier.settings.style && tidied(keptFrom(earlier.settings.style).style) : style
  const taken: Command[] = [...(drawn ? [{ do: 'settings', field: ['style'], to: drawn } as const] : []), ...(earlier ? takenOver(project, earlier) : [])]
  const result = taken.length > 0 ? apply(project, taken, 'architect') : null
  if (result && !result.ok) return result.reason
  return result ? result.project : project
}

/** Adds the finishes and compositions of an earlier project, with the shared values that they follow. */
function takenOver(project: Project, earlier: Project): Command[] {
  const names = new Map<string, Id>()
  const add = (to: 'finishes' | 'globals' | 'assemblies', entry: { id: Id }): Command => {
    let id = entry.id
    while (Object.hasOwn(project[to], id)) id += '-2'
    names.set(`${to}/${entry.id}`, id)
    return { do: 'add', to, entry: { ...entry, id } }
  }
  const assemblies = Object.values(earlier.assemblies)
  const shared = new Set(assemblies.flatMap(({ layers }) => layers.flatMap(({ thickness }) => ('global' in thickness ? [thickness.global] : []))))
  const finishes = Object.values(earlier.finishes).map((finish) => add('finishes', finish))
  const globals = [...shared].map((id) => add('globals', find(earlier.globals, id)!))
  const follow = (thickness: Param): Param => ('global' in thickness ? { global: names.get(`globals/${thickness.global}`)! } : 'value' in thickness ? given(thickness.value) : thickness)
  return [...finishes, ...globals, ...assemblies.map((assembly) => add('assemblies', {
    ...assembly,
    layers: assembly.layers.map((layer) => ({ ...layer, thickness: follow(layer.thickness), ...(layer.material && { material: names.get(`finishes/${layer.material}`)! }) })),
  } as { id: Id }))]
}

/** The drawing choices of an earlier project. What belongs to its site and to its client is not taken. */
export function choicesOf({ settings }: Project): Partial<SettingsDraft> {
  const { sheetFormat, scales, planCut, areaRule, block } = draftOf(settings)
  return { sheetFormat, scales, planCut, areaRule, block: { project: '', client: '', author: block.author } }
}
