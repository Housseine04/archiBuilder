import type { Id } from '../core/types'
import type { KeptReading, Part } from './types'

/**
 * What the app and the connector of Claude say to each other, under /api/ like the rest. Times are in milliseconds since 1970.
 *
 * GET /api/claude → ClaudeAccount                      DELETE /api/claude/connections/:id → null
 * GET /api/projects/:id/readings → SheetState[]        PUT    /api/projects/:id/readings/:sheet, { parts } → SheetState
 * POST /api/projects/:id/readings → SheetState[]       PUT    /api/projects/:id/readings/:sheet/pictures/<n>, a PNG → SheetState
 * POST /api/projects/:id/claude, Ask → Work            DELETE /api/projects/:id/readings/:sheet → null
 */

/** One Claude account that the architect let in. */
export interface Connection {
  id: Id
  /** The program that asked, such as « Claude ». */
  name: string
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

export type Ask = { kind: 'read'; sheets: Id[] } | { kind: 'change' }

/** One line to give to Claude. Without its code, Claude can reach no project. */
export interface Work {
  code: string
  line: string
  ends: number
}

/** What the architect is asked before Claude is let in. */
export interface Entrance {
  /** Who asks, as it calls itself. */
  name: string
  /** Where the answer goes. */
  host: string
  /** A program on this very computer, whatever it calls itself. */
  isLocal: boolean
}
