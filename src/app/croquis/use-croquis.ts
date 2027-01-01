import { useEffect, useRef, useState } from 'react'
import type { CroquisId, Project } from '../../core/types'
import type { CroquisSheet, Neighbour } from '../../croquis'

/** A croquis with the address of its picture, which shows everything but the notes. */
export interface Loaded {
  sheet: CroquisSheet
  url: string
}

interface Drawn {
  project: Project
  neighbours: readonly Neighbour[]
}

/** A replaced picture stays on the screen until the new one is read. */
const READING = 10_000

/** The croquis as they are now, one after the other. Each stays until its new version is there. */
export function useCroquis({ project, neighbours }: Drawn, wanted: readonly CroquisId[], ask: (id: CroquisId) => Promise<CroquisSheet>) {
  const kept = useRef(new Map<CroquisId, Loaded & { of: Drawn }>())
  const asking = useRef(ask)
  asking.current = ask
  const [all, setAll] = useState<ReadonlyMap<CroquisId, Loaded>>(new Map())
  const [isDrawing, setIsDrawing] = useState(false)
  const list = wanted.join()

  useEffect(() => {
    let isGone = false
    function take(id: CroquisId, sheet: CroquisSheet) {
      const old = kept.current.get(id)
      // A note that moves does not change the picture under it.
      const isSame = old?.sheet.svg === sheet.svg
      kept.current.set(id, { of: { project, neighbours }, sheet, url: isSame ? old.url : URL.createObjectURL(new Blob([sheet.svg], { type: 'image/svg+xml' })) })
      if (old && !isSame) setTimeout(() => URL.revokeObjectURL(old.url), READING)
      setAll(new Map(kept.current))
    }
    async function draw() {
      const late = (list.split(',') as CroquisId[]).filter((id) => {
        const of = kept.current.get(id)?.of
        return of?.project !== project || of.neighbours !== neighbours
      })
      setIsDrawing(late.length > 0)
      for (const id of late) {
        const sheet = await asking.current(id)
        if (isGone) return
        take(id, sheet)
      }
      setIsDrawing(false)
    }
    draw().catch(() => undefined)
    return () => { isGone = true }
  }, [project, neighbours, list])

  useEffect(() => {
    const { current } = kept
    return () => current.forEach(({ url }) => URL.revokeObjectURL(url))
  }, [])

  return { all, isDrawing }
}
