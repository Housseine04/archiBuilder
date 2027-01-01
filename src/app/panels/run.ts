import type { Command } from '../../core/types'
import { useWorkshop } from '../context'

/** Runs the commands of a panel in one step. It gives the reason in French when they are refused, before or by the core. */
export function useRun(): (label: string, commands: Command[] | string) => string | null {
  const { desk } = useWorkshop()
  return (label, commands) => (typeof commands === 'string' ? commands : commands.length === 0 ? null : desk.run(label, commands))
}
