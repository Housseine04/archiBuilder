import { createContext, use, useSyncExternalStore } from 'react'
import type { Id } from '../../core/types'
import type { Board, BoardState } from '../../edit/types'
import { createBoard } from '../../edit'
import type { Desk } from '../desk'
import { firstStorey } from './choosing'
import type { Place } from './easel'
import type { Asked } from './pad'

/** What every part of the drawing screen uses. */
export interface Bench {
  board: Board
  /** Opens the figures for a value. */
  ask(asked: Asked | null): void
  /** Says why something was refused that the board knows nothing of, as long as the same elements are selected. */
  tell(reason: string): void
  /** A tool needs a composition, and the project has none: the architect asks to make it. */
  onMissing(): void
}

export const BenchContext = createContext<Bench | null>(null)

export function useBench(): Bench {
  const bench = use(BenchContext)
  if (!bench) throw new Error('Outside of the drawing screen')
  return bench
}

export function useBoard<R>(pick: (state: BoardState) => R): R {
  const { board } = useBench()
  const read = () => pick(board.state())
  return useSyncExternalStore(board.subscribe, read, read)
}

interface Table {
  project: Id
  board: Board
  /** What was in sight the last time, or null for the whole plan. */
  place: Place | null
}

/** One for each open project: it keeps its tool, its choices and its place while the architect looks at another screen. */
const tables = new WeakMap<Desk, Table>()

export function tableOf(desk: Desk): Table {
  const { project } = desk.state.get()
  const kept = tables.get(desk)
  if (kept?.project === project.id) return kept
  const board = createBoard(project, desk.run)
  board.setStorey(firstStorey(project))
  const table = { project: project.id, board, place: null }
  tables.set(desk, table)
  return table
}
