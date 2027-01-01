import type { Point } from '../../core/types'
import type { Board } from '../../edit/types'
import { NUDGE, SLIDE, ZOOM_STEP } from './constants'
import type { Easel } from './easel'
import type { Asked } from './pad'
import { TOOLS } from './tools'

interface Keys {
  root: HTMLElement
  board: Board
  easel: Easel
  ask(asked: Asked): void
}

const ARROWS: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }

/** The keyboard of a laptop, or the one of a tablet. Fields, menus and other screens keep their own keys. */
export function listenKeys({ root, board, easel, ask }: Keys): () => void {
  function isElsewhere(target: EventTarget | null) {
    if (!(target instanceof Element) || target === document.body) return false
    // The buttons at the edge, which the panels give the keyboard back to when they close, have no keys of their own.
    return (!root.contains(target) && target.closest('.rail') === null) || target.closest('input, select, [role="dialog"]') !== null
  }

  function down(event: KeyboardEvent) {
    // Behind the list of the projects, nothing changes.
    if (root.closest('[inert]')) return
    if (event.key === 'Alt') easel.aid({ isFree: true })
    if (event.key === 'Shift') easel.aid({ isStraight: true })
    if (event.defaultPrevented || isElsewhere(event.target) || event.metaKey || event.ctrlKey) return
    // A button in use keeps the keys that press it.
    const isOnButton = event.target instanceof Element && event.target.closest('button') !== null
    if (isOnButton && (event.key === 'Enter' || event.key === ' ')) return
    if (does(event)) event.preventDefault()
  }

  /** Whether the key means something here. */
  function does({ key, code, shiftKey, repeat }: KeyboardEvent): boolean {
    const { entries, selected, isDrawing } = board.state()
    if (key === ' ') easel.aid({ isSliding: true })
    else if (key === 'Escape') board.back()
    else if (key === 'Enter') board.finish()
    else if (key === 'Delete' || key === 'Backspace') {
      // While something is drawn, it takes back its last point rather than an element.
      if (isDrawing) board.back()
      else if (selected.length > 0) board.remove()
    } else if (key in ARROWS) {
      const [x, y] = ARROWS[key]!
      const step = shiftKey ? NUDGE.large : NUDGE.usual
      if (selected.length > 0 && !isDrawing) board.nudge([x * step, y * step])
      else easel.slide(-x * SLIDE, y * SLIDE)
    } else if (/^[0-9]$/.test(key)) {
      if (entries[0]) ask({ kind: 'entry', field: entries[0].field, typed: key })
    } else if (key === '+' || key === '=') easel.zoom(ZOOM_STEP)
    else if (key === '-') easel.zoom(1 / ZOOM_STEP)
    else if (key.toLowerCase() === 'v' || code === 'Home') easel.fit()
    else {
      const tool = TOOLS.find((one) => one.key === key.toLowerCase())
      if (!tool || repeat) return false
      board.setTool(tool.id)
    }
    return true
  }

  function up(event: KeyboardEvent) {
    if (event.key === 'Alt') easel.aid({ isFree: false })
    if (event.key === 'Shift') easel.aid({ isStraight: false })
    if (event.key === ' ') easel.aid({ isSliding: false })
  }

  const release = () => easel.aid({ isFree: false, isStraight: false, isSliding: false })
  const stop = new AbortController()
  const { signal } = stop
  window.addEventListener('keydown', down, { signal })
  window.addEventListener('keyup', up, { signal })
  // A key let go in another window is not heard here.
  window.addEventListener('blur', release, { signal })
  return () => stop.abort()
}
