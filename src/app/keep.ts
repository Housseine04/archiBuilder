import type { DrawingStyle, Finish, Id, Item, Project } from '../core/types'
import type { Display, SavedCamera } from '../view/types'
import type { ExampleId } from './examples'

/** A view saved by the architect: where one looks from, and what is displayed. */
export interface SavedView {
  id: string
  name: string
  camera: SavedCamera
  /** What was not there yet when the view was saved is absent. */
  display: Omit<Display, 'selected' | 'people' | 'surroundings'> & Partial<Pick<Display, 'people' | 'surroundings'>>
}

/**
 * Of each record and of each copy in a file.
 * It goes up with every addition to the project format or to what is kept, so that an older app says so instead of misreading it.
 */
export const VERSION = 3

/** What is kept of one project. Times are in milliseconds since 1970. */
export interface Kept {
  version: number
  id: Id
  /** Goes up with every change. Whoever writes says which one the change is based on. */
  revision: number
  /** The invented building that it is, or null for a project of the architect. */
  example: ExampleId | null
  /** Null while an example was not changed. */
  project: Project | null
  views: SavedView[]
  /** 0 when it was never opened. */
  opened: number
  /** Time of the last change of the project or of its views, 0 when there was none. */
  changed: number
  /** Changes made since the last copy in a file. */
  uncopied: number
  /** Time of that copy, 0 when there was never one. Absent when it is not known. */
  copied?: number
  /** Time of its deletion. It can be taken back for a while. */
  removed: number | null
  /** What it was sent online under, and `changed` at that time. Written before it leaves, so that a page closed on the way does not make two projects of one. */
  sent?: { as: Id; changed: number }
}

/** Something that the architect keeps for every project: a finish, an object of the library with its own size and colour, or the style of the drawings. */
export type Mine = { id: Id; name: string } & (
  | { kind: 'finish'; finish: Pick<Finish, 'pattern' | 'colour'> }
  | { kind: 'item'; item: Pick<Item, 'model' | 'variant' | 'colour' | 'scale'> }
  | { kind: 'style'; style: DrawingStyle }
)

/** Somewhere that keeps projects, and what goes with the architect from one to the next. */
export interface Place {
  list(): Promise<Kept[]>
  read(id: Id): Promise<Kept | undefined>
  /** Keeps it, unless something else than revision `basedOn` is there: that one then stays, and is given back. */
  write(kept: Kept, basedOn: number): Promise<Kept | null>
  /** Changes what is there now, whoever wrote it last, and gives back the result. */
  amend(id: Id, change: (now: Kept | undefined) => Kept): Promise<Kept>
  remove(id: Id): Promise<void>
  library(): Promise<Mine[]>
  keepMine(mine: Mine): Promise<void>
  forgetMine(id: Id): Promise<void>
  /** Told which project changed elsewhere, or null when it could be anything. */
  watch(listener: (id: Id | null) => void): void
  /** Told when a newer app took the place over. From then on, this one can no longer keep anything. */
  onOutdated(listener: () => void): void
}

export interface Tables {
  kept: Kept
  library: Mine
}

/** The few things asked of a database, so that the tests can do without one. */
export interface Database {
  all<T extends keyof Tables>(table: T): Promise<Tables[T][]>
  get<T extends keyof Tables>(table: T, id: Id): Promise<Tables[T] | undefined>
  /** Gives back what was there before. */
  put<T extends keyof Tables>(table: T, entry: Tables[T]): Promise<Tables[T] | undefined>
  /** Reads and writes without anything in between, and gives back what was written. */
  update<T extends keyof Tables>(table: T, id: Id, change: (now: Tables[T] | undefined) => Tables[T]): Promise<Tables[T]>
  delete(table: keyof Tables, id: Id): Promise<void>
  /** To the other tabs. */
  tell(id: Id | null): void
  /** From the other tabs. Null also comes after a time when something may have been missed. */
  hear(listener: (id: Id | null) => void): void
  onOutdated(listener: () => void): void
}

export const placeOf = (database: Database): Place => ({
  list: () => database.all('kept'),
  read: (id) => database.get('kept', id),
  async write(kept, basedOn) {
    // Written at once and only then compared, because the page may be closed right after the change.
    const before = await database.put('kept', kept)
    const isOvertaken = before !== undefined && before.revision !== basedOn
    if (isOvertaken) await database.put('kept', before)
    database.tell(kept.id)
    return isOvertaken ? before : null
  },
  async amend(id, change) {
    const now = await database.update('kept', id, change)
    database.tell(id)
    return now
  },
  async remove(id) {
    await database.delete('kept', id)
    database.tell(id)
  },
  library: () => database.all('library'),
  async keepMine(mine) {
    await database.put('library', mine)
    database.tell(null)
  },
  async forgetMine(id) {
    await database.delete('library', id)
    database.tell(null)
  },
  watch: database.hear,
  onOutdated: database.onOutdated,
})

/** What version 1 kept: only the examples could be changed. */
export interface FirstKept {
  example: ExampleId
  project: Project | null
  views: SavedView[]
  /** Time of the last use. */
  at: number
}

export const migrated = ({ example, project, views, at }: FirstKept): Kept =>
  ({ version: VERSION, id: example, revision: 1, example, project, views, opened: at, changed: project || views.length > 0 ? at : 0, uncopied: 0, removed: null })
