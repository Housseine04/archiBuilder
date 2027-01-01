import { useEffect, useMemo, useState } from 'react'
import type { Sheet } from '../../core/types'
import { sizeOf } from '../../sheets/record'
import type { SheetFile } from '../../sheets/types'
import { createStore, type Store } from '../store'
import type { Drawer } from './drawer'
import { openPicture, type SheetPicture } from './sheet-picture'

export interface Shown {
  state: 'waiting' | 'shown' | 'missing' | 'failed'
  /** Why it failed, in French. */
  failure?: string
  file: SheetFile | null
  picture: SheetPicture | null
}

const WAITING: Shown = { state: 'waiting', file: null, picture: null }

/** The picture of a sheet, if there is one. It changes, and is told again, when a better one is ready. Another `attempt` looks for it again. */
export function useSheetPicture(drawer: Drawer, sheet: Sheet | null, attempt = 0): Store<Shown> {
  const store = useMemo(() => createStore<Shown>(WAITING), [sheet?.id])
  const source = JSON.stringify(sheet?.source)
  useEffect(() => {
    if (!sheet) return
    let isOver = false
    let picture: SheetPicture | null = null
    void (async () => {
      try {
        const file = await drawer.open(sheet)
        if (file && !isOver) picture = await openPicture(file, sizeOf(sheet.size!), drawer.darkroom, () => store.set({}))
        if (isOver) picture?.dispose()
        else store.set(file ? { state: 'shown', file, picture } : { ...WAITING, state: 'missing' })
      } catch (error) {
        if (!isOver) store.set({ ...WAITING, state: 'failed', failure: error instanceof Error ? error.message : String(error) })
      }
    })()
    return () => {
      isOver = true
      store.set(WAITING)
      picture?.dispose()
    }
  }, [drawer, store, source, attempt])
  return store
}

/** The small picture of a sheet, for a list. Null when there is none, undefined as long as it is looked for. */
export function useSmall(drawer: Drawer, sheet: Sheet, attempt = 0): Blob | null | undefined {
  const [small, setSmall] = useState<Blob | null>()
  const source = JSON.stringify(sheet.source)
  useEffect(() => {
    let isOver = false
    drawer.small(sheet).then((found) => { if (!isOver) setSmall(found) }, () => undefined)
    return () => { isOver = true }
  }, [drawer, sheet.id, source, attempt])
  return small
}

/** An address for a picture that is kept here, as long as it is shown. */
export function useAddress(picture: Blob | null | undefined): string | undefined {
  const [address, setAddress] = useState<string>()
  useEffect(() => {
    if (!picture) return setAddress(undefined)
    const made = URL.createObjectURL(picture)
    setAddress(made)
    return () => URL.revokeObjectURL(made)
  }, [picture])
  return address
}
