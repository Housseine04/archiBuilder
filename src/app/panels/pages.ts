import { createContext, use } from 'react'
import type { Id, Project } from '../../core/types'

/** Something that a panel opens in its place, with a way back. */
export interface Page {
  /** Null once what it shows is gone, by an undo for example. The page then closes. */
  title(project: Project): string | null
  view: React.ReactNode
}

export interface PanelActions {
  open(page: Page): void
  back(): void
  /** Chooses these elements instead, and brings them in front of the eyes. */
  select(ids: readonly Id[]): void
  /** Whether the maquette can be seen beside the panel, and whether the plan can. */
  hasPicture: boolean
  hasPlan: boolean
}

export const PanelContext = createContext<PanelActions | null>(null)

export function usePanel(): PanelActions {
  const actions = use(PanelContext)
  if (!actions) throw new Error('Outside of a panel')
  return actions
}
