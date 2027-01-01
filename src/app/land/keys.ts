import type { Point } from '../../core/types'
import type { LandBoard } from '../../edit/land'
import { NUDGE, SLIDE, ZOOM_STEP } from '../draft/constants'
import type { LandSheet } from './sheet'
import { TOOLS } from './tools'

interface Keys {
  root: HTMLElement
  board: LandBoard
  sheet: LandSheet
  ask(field: string, typed: string): void
}

const ARROWS: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }

/** The keyboard on the plan of the land, as on the other plans. Fields keep their own keys. */
export function listenKeys({ root, board, sheet, ask }: Keys): () => void {
  const isElsewhere = (target: EventTarget | null) =>
    target instanceof Element && target !== document.body && (!root.contains(target) || target.closest('input, select, [role="dialog"], .land-side') !== null)

  function down(event: KeyboardEvent) {
    if (event.key === 'Alt') sheet.aid({ isFree: true })
    if (event.key === 'Shift') sheet.aid({ isStraight: true })
    if (isElsewhere(event.target) || event.metaKey || event.ctrlKey) return
    // A button in use keeps the keys that press it.
    if (event.target instanceof Element && event.target.closest('button') && (event.key === 'Enter' || event.key === ' ')) return
    if (does(event)) event.preventDefault()
  }

  /** Whether the key means something here. */
  function does({ key, shiftKey, repeat }: KeyboardEvent): boolean {
    const { entries, selected, isDrawing } = board.state()
    if (key === ' ') sheet.aid({ isSliding: true })
    else if (key === 'Escape') board.back()
    else if (key === 'Enter') board.finish()
    else if (key === 'Delete' || key === 'Backspace') {
      if (isDrawing) board.back()
      else if (selected !== null) board.remove()
    } else if (key in ARROWS) {
      const [x, y] = ARROWS[key]!
      const step = shiftKey ? NUDGE.large : NUDGE.usual
      if (selected !== null && !isDrawing) board.nudge([x * step, y * step])
      else sheet.slide(-x * SLIDE, y * SLIDE)
    } else if (/^[0-9-]$/.test(key)) {
      if (entries[0]) ask(entries[0].field, key === '-' ? '−' : key)
    } else if (key === '+' || key === '=') sheet.zoom(ZOOM_STEP)
    else if (key.toLowerCase() === 'v') sheet.fit()
    else {
      const tool = TOOLS.find((one) => one.key === key.toLowerCase())
      if (!tool || repeat) return false
      board.setTool(tool.id)
    }
    return true
  }

  function up(event: KeyboardEvent) {
    if (event.key === 'Alt') sheet.aid({ isFree: false })
    if (event.key === 'Shift') sheet.aid({ isStraight: false })
    if (event.key === ' ') sheet.aid({ isSliding: false })
  }

  const stop = new AbortController()
  const { signal } = stop
  window.addEventListener('keydown', down, { signal })
  window.addEventListener('keyup', up, { signal })
  // A key let go in another window is not heard here.
  window.addEventListener('blur', () => sheet.aid({ isFree: false, isStraight: false, isSliding: false }), { signal })
  return () => stop.abort()
}
