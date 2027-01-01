import { storeysOf } from '../../core/storeys'
import type { Command, Id, Project } from '../../core/types'
import { orderIn } from '../../reading/names'
import { addStorey, roofsToLift } from '../panels/storey-commands'

/** Adds the storey that a sheet names, empty and of unknown height, and says that the sheet shows it. Null when the architect has more to decide: where it goes, or what becomes of the roof. */
export function onNewStorey(project: Project, sheet: Id, name: string): Command[] | null {
  const [order, storeys] = [orderIn(name), storeysOf(project)]
  const [first, last] = [storeys[0]?.order ?? 0, storeys.at(-1)?.order ?? -1]
  const side = order === last + 1 ? 'above' : order === first - 1 && storeys.length > 0 ? 'below' : null
  if (side === null || (side === 'above' && roofsToLift(project).length > 0)) return null
  const commands = addStorey(project, { side, name, height: null, liftsRoof: false, copies: null })
  const storey = commands.flatMap((command) => (command.do === 'add' && command.to === 'storeys' ? [command.entry.id] : []))[0]!
  return [...commands, { do: 'set', in: 'sheets', id: sheet, field: ['shows'], to: { kind: 'plan', storey } }]
}
