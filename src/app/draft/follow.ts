import type { Id, Project } from '../../core/types'
import { find } from '../../core/values'
import type { Board } from '../../edit/types'
import type { Connection } from '../../online/connection'
import { OFFLINE } from '../../online/line'
import type { Desk } from '../desk'
import { sameIds, type Selection } from '../selection'
import { onStorey } from './choosing'

/** Draws another storey, with the same choices at its own levels. */
export function goToStorey(board: Board, project: Project, next: Id | null): void {
  const { storey, choices } = board.state()
  if (next === storey) return
  board.choose(onStorey(project, choices, storey, next))
  board.setStorey(next)
}

/**
 * Keeps the plan and the other screens on the same elements. What is chosen elsewhere takes the plan to its storey,
 * and `reveal` brings it into sight.
 */
export function follow(board: Board, desk: Pick<Desk, 'state'>, selection: Selection, reveal: (ids: readonly Id[]) => void): () => void {
  let seen = selection.state.get()
  let own = board.state()
  let isTaking = false

  function tell() {
    const now = board.state()
    const before = own
    own = now
    if (isTaking) return
    if (now.storey !== before.storey) selection.goTo(now.storey)
    if (now.selected !== before.selected) selection.select(now.selected)
  }

  function take() {
    const before = seen
    seen = selection.state.get()
    const { ids, storey, sought } = seen
    const { project } = desk.state.get()
    isTaking = true
    if (storey !== null && storey !== before.storey) goToStorey(board, project, storey)
    const isSought = sought !== before.sought
    const isOther = ids !== before.ids && !sameIds(ids, board.state().selected)
    const at = isSought || isOther ? find(project.elements, ids[0] ?? '')?.storey : undefined
    if (at !== undefined) goToStorey(board, project, at)
    if (isSought || isOther) board.select(ids)
    isTaking = false
    own = board.state()
    selection.goTo(own.storey)
    if (isSought || isOther) reveal(ids)
  }

  const stops = [board.subscribe(tell), selection.state.subscribe(take)]
  // What was chosen while the plan was away.
  if (sameIds(seen.ids, own.selected)) selection.goTo(own.storey)
  else selection.seek(seen.ids)
  return () => stops.forEach((stop) => stop())
}

/** What was refused for lack of a connection can be drawn again once it is back: the words about it go. */
export const forgetOffline = (board: Board, connection: Pick<Connection, 'onBack'>): (() => void) =>
  connection.onBack(() => { if (board.state().hint?.text === OFFLINE) board.select(board.state().selected) })
