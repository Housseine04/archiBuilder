import type { Id } from '../core/types'
import type { Change, Me, Opened, ProjectCard } from './types'

/** A change that the server has not accepted: on its way, or refused. */
export interface Waiting {
  /** That of the change. */
  id: Id
  project: Id
  change: Change
  /** Goes up with each change, so that they leave in the order in which they were made. */
  order: number
  /** In French, when the server refused it. */
  reason: string | null
}

export interface KeptFile {
  bytes: ArrayBuffer
  type: string
}

/** What the architect did here to « Ma bibliothèque », which the account has not taken yet. */
export interface LibraryDue {
  /** Whether the account ever answered this device about it. */
  isKnown: boolean
  /** By entry, what was done last. The mark is another one each time, so that what changed again while it was sent stays due. */
  due: Record<Id, { is: 'put' | 'removed'; mark: number }>
}

/** What this device keeps of the projects that are online, to show them without a connection. */
export interface Copies {
  me(): Promise<Me | null>
  keepMe(me: Me): Promise<void>
  cards(): Promise<ProjectCard[]>
  keepCards(cards: readonly ProjectCard[]): Promise<void>
  /** The projects that can be shown without a connection. */
  ids(): Promise<Id[]>
  project(id: Id): Promise<Opened | undefined>
  /** Another tab may have a newer one: that one then stays. */
  keepProject(id: Id, opened: Opened): Promise<void>
  /** Its copy and its files. What waits stays, unless everything goes. */
  forgetProject(id: Id): Promise<void>
  /** In their order. Those of every project when none is named. */
  waiting(project?: Id): Promise<Waiting[]>
  keepWaiting(waiting: Waiting): Promise<void>
  forgetWaiting(id: Id): Promise<void>
  file(project: Id, id: Id): Promise<KeptFile | undefined>
  keepFile(project: Id, id: Id, file: KeptFile): Promise<void>
  forgetFile(project: Id, id: Id): Promise<void>
  /** Changes it with nothing in between, whatever the other tabs do, and gives the result. */
  noteLibrary(change: (now: LibraryDue) => LibraryDue): Promise<LibraryDue>
  /** Nothing of the account stays on this device. */
  clear(): Promise<void>
}
