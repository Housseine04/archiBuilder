import type { ComponentType } from 'react'
import type { Id, Point } from '../core/types'
import type { Online } from '../online/online'
import type { Workshop } from './context'
import type { PanelId } from './panels/side'
import type { IconName } from './parts/icons'
import type { Screen } from './top-bar'

/** A place on a sheet of the architect, such as where a value was read. */
export interface SheetPlace {
  sheet: Id
  at?: Point | undefined
}

/** A screen with its own tab, before « Dessin ». */
export interface PartScreen {
  id: Screen
  name: string
  View: ComponentType<{ focus: SheetPlace | null }>
}

/** What a panel shows is found with the hooks of context.ts, navigation.ts and panels/pages.ts. */
export interface PartPanel {
  id: PanelId
  name: string
  icon: IconName
  /** Of use beside the maquette only, and not beside the plan. */
  isPictureOnly: boolean
  /** Otherwise it opens from another place, such as the menu of the project. */
  isInRail: boolean
  View: ComponentType
}

/** A line of the menu of the project. */
export interface PartEntry {
  name: string
  isFor(workshop: Workshop): boolean
  /** A panel, or a window of its own. */
  opens: PanelId | ComponentType<{ onClose(): void }>
}

/** What a part keeps beside the project itself, such as the pictures of its sheets. */
export interface PartKeeping {
  /** A project of this device was duplicated on it. */
  copied?(from: Id, to: Id): Promise<void>
  /** It went online, where it may have another identifier. It leaves this device once this is done. */
  brought?(from: Id, to: Id, online: Online): Promise<void>
  /** It is gone from this device for good. */
  erased?(id: Id): Promise<void>
}

/** What a part of the app adds to the screens that all of them share. Its views come from `later`, so that they cost nothing until they open. */
export interface Part {
  screen?: PartScreen
  panels?: readonly PartPanel[]
  entries?: readonly PartEntry[]
  /** The second page of « Plans », beside the technical drawings. */
  page?: { name: string; View: ComponentType }
  /** Over the maquette as long as the project is open, also when there is nothing to see of it. */
  Over?: ComponentType
  keeping?: PartKeeping
}
