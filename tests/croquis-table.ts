import { vi } from 'vitest'
import { createBench } from '../src/app/croquis/bench'
import { createTable } from '../src/app/croquis/table'
import type { CroquisSheet, SheetNote } from '../src/croquis'
import { croquisCommand } from '../src/croquis/choices'
import type { Spot } from '../src/draw/types'
import { createSession, type Project } from '../src/project'

/** A table without a browser: an A3 sheet at 2 px for a millimetre, 20 px from the top left corner, and hands that are made up. */

const ROOM = { width: 880, height: 634 }

class Box extends EventTarget {
  style: Record<string, string> = {}
  attributes: Record<string, string> = {}
  clientWidth = ROOM.width
  clientHeight = ROOM.height
  src = ''
  complete = false
  getBoundingClientRect() { return { left: 0, top: 0, ...ROOM } }
  setAttribute(name: string, value: string) { this.attributes[name] = value }
  setPointerCapture() {}
  focus() {}
}

/** 40 × 4 mm around [100, 60], about a place at [60, 40]. */
export const note = (id: string, kind: SheetNote['kind'] = 'text', [x, y]: Spot = [100, 60]): SheetNote =>
  ({ id, kind, text: 'Un seuil couvert', box: { minX: x - 20, maxX: x + 20, minY: y - 2, maxY: y + 2 }, from: [60, 40], isAnchored: true, leader: '', written: '' })

export const sheetOf = (notes: SheetNote[]): CroquisSheet => ({
  id: 'angle', title: "L'angle", width: 420, height: 297, svg: '<svg></svg>', notes, at: [10, 10], scale: 1, lacks: [], hidden: [], aside: [], missing: [],
  targets: [{ on: { element: 'door0', at: [4, 3, 1] }, spot: [60, 40] }, { on: { element: 'window0', at: [2, 0, 1.5] }, spot: [90, 40] }],
})

export function createDesk(project: Project, sheet: CroquisSheet) {
  let clock = 1000
  let pictures: Array<(now: number) => void> = []
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout: () => 0 }))
  vi.stubGlobal('document', new EventTarget())
  vi.stubGlobal('WheelEvent', { DOM_DELTA_LINE: 1, DOM_DELTA_PAGE: 2 })
  vi.stubGlobal('performance', { now: () => clock })
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('requestAnimationFrame', (draw: (now: number) => void) => pictures.push(draw))
  vi.stubGlobal('cancelAnimationFrame', () => { pictures = [] })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })

  const session = createSession(project)
  const bench = createBench((label, make) => {
    const result = session.run([croquisCommand(make(session.project.settings.croquis ?? {}))], { author: 'architect', label })
    return result.ok ? null : result.reason
  })
  const [frame, over] = [new Box(), new Box()]
  const table = createTable({ frame, over, image: new Box(), canvas: new Box() } as unknown as Parameters<typeof createTable>[0], bench)
  table.open({ id: sheet.id, url: 'blob:', width: sheet.width, height: sheet.height, at: sheet.at, scale: sheet.scale })
  bench.show(sheet)

  function pointer(pointerType: 'pen' | 'touch' | 'mouse', pointerId: number) {
    let at: Spot = [0, 0]
    /** From millimetres of the croquis to pixels: 20 + 2 × (10 + x), and 20 + 2 × (297 - 10 - y). */
    const tell = (type: string, buttons: number, pressure: number) => {
      const event = Object.assign(new Event(type, { cancelable: true }), {
        pointerType, pointerId, button: 0, buttons, pressure, width: 20, height: 20, clientX: 20 + 2 * (10 + at[0]), clientY: 20 + 2 * (287 - at[1]),
      })
      Object.defineProperty(event, 'timeStamp', { value: (clock += 16) })
      frame.dispatchEvent(event)
    }
    const hand = {
      down(next: Spot, pressure = 0.4) { at = next; tell('pointerdown', 1, pressure); return hand },
      move(next: Spot, pressure = 0.4) { at = next; tell('pointermove', 1, pressure); return hand },
      hover(next: Spot) { at = next; tell('pointermove', 0, 0); return hand },
      up() { tell('pointerup', 0, 0); return hand },
      tap: (next: Spot) => hand.down(next).up(),
    }
    return hand
  }

  return {
    bench, session, table,
    state: () => bench.state.get(),
    notes: () => session.project.settings.croquis?.notes ?? {},
    facts: () => session.project.settings.croquis?.facts ?? {},
    steps: () => session.history().filter(({ undone }) => !undone).map(({ label }) => label),
    /** Where the sheet is: its corner in pixels, and the pixels for a millimetre. */
    view: () => over.attributes.transform!.match(/-?[\d.]+/g)!.map(Number),
    draw() { for (let i = 0; i < 200 && pictures.length > 0; i++) { const now = pictures; pictures = []; clock += 16; now.forEach((draw) => draw(clock)) } },
    wait: (time: number) => { clock += time },
    pen: () => pointer('pen', 50), mouse: () => pointer('mouse', 90), finger: (id = 1) => pointer('touch', id),
  }
}
