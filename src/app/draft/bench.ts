import { createContext, use, useSyncExternalStore } from 'react'
import type { Id } from '../../core/types'
import type { Board, BoardState } from '../../edit/types'
import { createBoard } from '../../edit'
import type { Desk } from '../desk'
import { firstStorey } from './choosing'
import type { Asked } from './pad'

export type Missing = 'assemblies' | 'levels' | 'storeys'

/** What every part of the drawing screen uses. */
export interface Bench {
  board: Board
  /** Opens the figures for a value. */
  ask(asked: Asked | null): void
  /** Says why something was refused that the board knows nothing of, as long as the same elements are selected. */
  tell(reason: string): void
  onMissing(what: Missing): void
}

export const BenchContext = createContext<Bench | null>(null)

export function useBench(): Bench {
  const bench = use(BenchContext)
  if (!bench) throw new Error('Outside of the drawing screen')
  return bench
}

export function useBoard<R>(pick: (state: BoardState) => R): R {
  const { board } = useBench()
  return useSyncExternalStore(board.subscribe, () => pick(board.state()))
}

/** One board for each open project: it keeps its tool and its choices while the architect looks at another screen. */
const boards = new WeakMap<Desk, { project: Id; board: Board }>()

export function boardOf(desk: Desk): Board {
  const { project } = desk.state.get()
  const kept = boards.get(desk)
  if (kept?.project === project.id) return kept.board
  const board = createBoard(project, desk.run)
  board.setStorey(firstStorey(project))
  boards.set(desk, { project: project.id, board })
  return board
}
