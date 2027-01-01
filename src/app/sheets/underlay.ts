import type { Id, Project, Sheet } from '../../core/types'
import { sizeOf } from '../../sheets/record'
import { createStore, type Store } from '../store'
import type { Drawer } from './drawer'
import type { Pen } from './lightbox'
import { openPicture, paintPlaced, type SheetPicture } from './sheet-picture'

export interface UnderlayState {
  isShown: boolean
  /** From 0, nothing, to 1, as the sheet is. */
  opacity: number
  /** The sheets of this storey that lie under its plan. */
  sheets: readonly Sheet[]
}

/** The architect's own sheets under the plan that is drawn. The plan asks it to paint after its white paper and its grid. */
export interface Underlay {
  state: Store<UnderlayState>
  /** Which storey is drawn. Call it again when the project changes. */
  follow(project: Project, storey: Id | null): void
  /** With the view of the plan: its origin in pixels, and the pixels of a metre. */
  paint(pen: Pen, view: { x: number; y: number; scale: number }, ratio: number): void
  dispose(): void
}

/** Pale enough to draw over. A display choice. */
const PALE = 0.45

/** `onBetter` is called whenever the plan has to be painted again. */
export function createUnderlay(drawer: Drawer, onBetter: () => void): Underlay {
  const state = createStore<UnderlayState>({ isShown: true, opacity: PALE, sheets: [] })
  /** By the picture itself: the same sheet with other corners is another one. */
  const pictures = new Map<string, { sheet: Sheet; picture: SheetPicture | null }>()
  let isOver = false
  const nameOf = ({ id, source }: Sheet) => `${id}/${JSON.stringify(source)}`

  function open(name: string, sheet: Sheet) {
    pictures.set(name, { sheet, picture: null })
    void drawer.open(sheet)
      .then((file) => file && openPicture(file, sizeOf(sheet.size!), drawer.darkroom, onBetter))
      .then((picture) => {
        const waiting = pictures.get(name)
        if (isOver || !waiting) return picture?.dispose()
        waiting.picture = picture
        onBetter()
      }, () => undefined)
  }

  const unlisten = state.subscribe(onBetter)
  return {
    state,
    follow(project, storey) {
      const sheets = Object.values(project.sheets).filter(({ shows, size, placed }) => shows.kind === 'plan' && shows.storey === storey && size && placed)
      const names = new Map(sheets.map((sheet) => [nameOf(sheet), sheet]))
      for (const [name, { picture }] of pictures) {
        if (names.has(name)) continue
        picture?.dispose()
        pictures.delete(name)
      }
      for (const [name, sheet] of names) {
        const known = pictures.get(name)
        if (known) known.sheet = sheet
        else open(name, sheet)
      }
      const before = state.get().sheets
      if (sheets.length !== before.length || sheets.some((sheet, i) => sheet !== before[i])) state.set({ sheets })
    },
    paint(pen, view, ratio) {
      const { isShown, opacity } = state.get()
      if (!isShown || opacity === 0) return
      pen.save()
      pen.globalAlpha = opacity
      // The paper of the sheet lets the grid through.
      pen.globalCompositeOperation = 'multiply'
      for (const { sheet, picture } of pictures.values()) if (picture) paintPlaced(pen, picture, sheet.placed!, view, ratio)
      pen.restore()
    },
    dispose() {
      isOver = true
      unlisten()
      for (const { picture } of pictures.values()) picture?.dispose()
      pictures.clear()
    },
  }
}
