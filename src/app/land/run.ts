import type { Command } from '../../core/types'

/** One step to undo. Gives the reason in French when it is refused, or null. */
export type Run = (label: string, commands: Command[]) => string | null
