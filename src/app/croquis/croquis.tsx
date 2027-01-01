import { useState } from 'react'
import type { Command, CroquisChoices, CroquisId, Project } from '../../core/types'
import type { CroquisSheet, Neighbour } from '../../croquis'
import { croquisCommand } from '../../croquis/choices'
import { CROQUIS } from '../../croquis/titles'
import { Board } from './board'
import { Reading } from './reading'
import { useCroquis } from './use-croquis'
import './croquis.css'

export interface CroquisProps {
  project: Project
  /** The same list until they change. */
  neighbours: readonly Neighbour[]
  /** Draws one for the project as it is now, away from the page that shows it. */
  sheet(id: CroquisId): Promise<CroquisSheet>
  /** One page for each. Null when the project has no sheet yet. */
  pdf(ids: readonly CroquisId[]): Promise<Uint8Array | null>
  /** Gives the reason in French when the change is refused, or null. */
  run(label: string, commands: Command[]): string | null
  /** Asks for the format of the sheets and the title block. */
  onSettings(): void
}

export type Change = (label: string, make: (choices: CroquisChoices) => CroquisChoices) => string | null

/** The six conception croquis as one board, or one of them with everything that can be chosen and written. */
export function Croquis({ project, neighbours, sheet, pdf, run, onSettings }: CroquisProps) {
  const [open, setOpen] = useState<CroquisId | null>(null)
  const { all, isDrawing } = useCroquis({ project, neighbours }, open ? [open] : CROQUIS, sheet)
  const choices = project.settings.croquis ?? {}
  const change: Change = (label, make) => {
    const next = make(choices)
    return JSON.stringify(next) === JSON.stringify(choices) ? null : run(label, [croquisCommand(next)])
  }
  const shared = { project, choices, change, pdf, sheet, onSettings, isDrawing, onOpen: setOpen }
  return open ? <Reading key={open} id={open} loaded={all.get(open)} {...shared} /> : <Board all={all} {...shared} />
}
