import { createContext, use } from 'react'
import type { PanelId } from './panels/side'
import type { SheetPlace } from './part'
import type { Tab } from './top-bar'

/** The ways from one screen of the open project to another. */
export interface Navigation {
  goTo(tab: Tab): void
  /** Beside the maquette or the plan, whichever was open last. */
  openPanel(id: PanelId): void
  openSheet(place: SheetPlace): void
}

export const NavigationContext = createContext<Navigation | null>(null)

export function useNavigation(): Navigation {
  const navigation = use(NavigationContext)
  if (!navigation) throw new Error('Outside of a project')
  return navigation
}
