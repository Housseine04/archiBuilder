import type { Account } from './account/account'
import type { Files } from './files/files'
import type { Room } from './project/room'

/** The same functions, asked from another object: every answer has to be waited for. */
export type Far<T> = {
  [Name in keyof T]: T[Name] extends (...given: infer Given) => infer Answer ? (...given: Given) => Promise<Awaited<Answer>> : Far<T[Name]>
}

/** What only the object itself can do, beside the functions of the project. */
interface RoomExtras {
  /** Opens the live channel of a screen. */
  live(request: Request, session: string, since: number): Promise<Response>
  /** Closes the channels of a session, or all of them with null. */
  close(session: string | null, reason: 'signed-out' | 'gone'): Promise<void>
  erase(): Promise<void>
}

interface FilesExtras {
  copyOf(project: string): Promise<{ name: string; bytes: ReadableStream<Uint8Array> }>
  copyFrom(project: string): Promise<void>
  erase(): Promise<void>
}

/** Every object of the online part. The connector of Claude uses it too. */
export interface Online {
  account: Far<Account>
  room(project: string): Far<Room> & RoomExtras
  files(project: string): Omit<Far<Files>, 'copyFrom' | 'copy'> & FilesExtras
}
