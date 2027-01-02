import type { Id } from '../core/types'
import type { KeptReading, Part, Problem } from './types'

/** What the app and the connector of Claude say to each other, in the form of `Api` in src/online/types.ts. Times are in milliseconds since 1970. */
export interface ReadingApi {
  'GET /api/claude': { takes: null; gives: ClaudeAccount }
  'DELETE /api/claude/connections/:connection': { takes: null; gives: null }
  /** Claude sent the architect here, and `query` is what it asked. The first one says who asks, the second one lets it in and asks for a recent passkey: see `confirm`. */
  'POST /api/claude/entrance': { takes: { query: string }; gives: Entrance }
  'POST /api/claude/entrance/yes': { takes: { query: string }; gives: { to: string } }

  'GET /api/projects/:id/readings': { takes: null; gives: SheetState[] }
  /** Puts in the project what the kept readings give now, after a sheet was named or placed. */
  'POST /api/projects/:id/readings': { takes: null; gives: SheetState[] }
  /** `read` comes with a project that was read before it went online: what it gave is in the project already. */
  'PUT /api/projects/:id/readings/:sheet': { takes: { parts: Part[]; read?: Pick<KeptReading, 'lines' | 'used'> }; gives: SheetState }
  'PUT /api/projects/:id/readings/:sheet/pictures/:n': { takes: Blob; gives: SheetState }
  /** Lines that the architect pasted. */
  'POST /api/projects/:id/readings/:sheet': { takes: { lines: string }; gives: Taken }
  'DELETE /api/projects/:id/readings/:sheet': { takes: null; gives: null }
  'POST /api/projects/:id/claude': { takes: Ask; gives: Work }
}

/** One Claude account that the architect let in. */
export interface Connection {
  id: Id
  /** The program that asked, such as « Claude ». */
  name: string
  /** The device from which the architect let it in, as `Me` names it. */
  from: string
  since: number
  used: number | null
}

export interface ClaudeAccount {
  /** The address to give to Claude. */
  address: string
  connections: Connection[]
}

/** One sheet whose pictures were prepared. */
export interface SheetState {
  sheet: Id
  parts: Part[]
  /** Pictures that did not arrive yet, from 0. */
  missing: number[]
  /** Null as long as Claude has not read it. */
  reading: KeptReading | null
}

/** What was understood of a reading. */
export interface Taken {
  things: number
  problems: Problem[]
}

export type Ask = { kind: 'read'; sheets: Id[] } | { kind: 'change' }

/** One line to give to Claude. Without its code, Claude can reach no project. */
export interface Work {
  code: string
  line: string
  ends: number
}

/** What the architect is told before Claude is let in. */
export interface Entrance {
  /** Who asks, as it calls itself. */
  name: string
  /** Where the answer goes. */
  host: string
  /** A program on this very computer, whatever it calls itself. */
  isLocal: boolean
  /** Where the program says who it is, when that is not at Claude: anybody can publish a program under any name. */
  site?: string
}
