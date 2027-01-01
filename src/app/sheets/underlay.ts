import type { Id, Project, Sheet } from '../../core/types'
import { boxOf, type Box } from '../../plan/polygon'
import { toProject } from '../../sheets/place'
import { sizeOf } from '../../sheets/record'
import { createStore, type Store } from '../store'
import type { Drawer } from './drawer'
import type { Pen } from './lightbox'
import { openPicture, paintPlaced, type SheetPicture } from './sheet-picture'

export interface UnderlayState {
  /** Those that the architect put aside for now. */
  hidden: ReadonlySet<Id>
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
  /** Told whenever the plan has to be painted again. */
  onChange(listener: () => void): () => void
  /** Gives back the memory of the pictures while no plan is shown. */
  clear(): void
  dispose(): void
}

const under = (project: Project, storey: Id | null) =>
  Object.values(project.sheets).filter(({ shows, size, placed }) => shows.kind === 'plan' && shows.storey === storey && size && placed)

/** All that the shown ones cover, in metres. Null without any. */
export function boxUnder(project: Project, storey: Id | null, hidden: ReadonlySet<Id>): Box | null {
  const corners = under(project, storey).filter(({ id }) => !hidden.has(id)).flatMap(({ size, placed }) => {
    const [width, height] = size!
    return ([[0, 0], [width, 0], [width, height], [0, height]] as const).map((spot) => toProject(placed!, sizeOf(size!), spot))
  })
  return corners.length > 0 ? boxOf(corners) : null
}

/** The plan and its sheets: what one draws over a sheet does not change what is the whole. */
export const joined = (a: Box | null, b: Box | null): Box | null => (a && b ? boxOf([[a.minX, a.minY], [a.maxX, a.maxY], [b.minX, b.minY], [b.maxX, b.maxY]]) : a ?? b)

/** Pale enough to draw over. A display choice. */
const PALE = 0.45

/** It belongs to the open project: the strength chosen for it stays while one looks at another screen. */
export function createUnderlay(drawer: Pick<Drawer, 'open' | 'darkroom'>): Underlay {
  const state = createStore<UnderlayState>({ hidden: new Set(), opacity: PALE, sheets: [] })
  /** By the picture itself: the same sheet with other corners is another one. */
  const pictures = new Map<string, { sheet: Sheet; picture: SheetPicture | null }>()
  const listeners = new Set<() => void>()
  const tell = () => { for (const listener of listeners) listener() }
  const nameOf = ({ id, source }: Sheet) => `${id}/${JSON.stringify(source)}`

  function open(name: string, sheet: Sheet) {
    const entry: { sheet: Sheet; picture: SheetPicture | null } = { sheet, picture: null }
    pictures.set(name, entry)
    void drawer.open(sheet)
      .then((file) => file && openPicture(file, sizeOf(sheet.size!), drawer.darkroom, tell))
      .then((picture) => {
        if (pictures.get(name) !== entry) return picture?.dispose()
        entry.picture = picture
        tell()
      }, () => undefined)
  }

  function clear() {
    for (const { picture } of pictures.values()) picture?.dispose()
    pictures.clear()
  }

  const unlisten = state.subscribe(tell)
  return {
    state,
    follow(project, storey) {
      const sheets = under(project, storey)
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
      const { hidden, opacity } = state.get()
      pen.save()
      pen.globalAlpha = opacity
      // The paper of the sheet lets the grid through.
      pen.globalCompositeOperation = 'multiply'
      for (const { sheet, picture } of pictures.values()) if (picture && !hidden.has(sheet.id)) paintPlaced(pen, picture, sheet.placed!, view, ratio)
      pen.restore()
    },
    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    clear,
    dispose() {
      unlisten()
      clear()
    },
  }
}
