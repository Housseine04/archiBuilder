import { useEffect, useRef, useState } from 'react'
import { storeysOf } from '../../core/storeys'
import type { Drawing, NotYet } from '../../draw'
import type { Project } from '../../project'
import { isSloped } from '../../shapes/roofs'
import { useDesk, useWorkshop } from '../context'
import type { Sheet } from '../worker/messages'

export type DrawingId = Drawing['id']

export interface Group {
  name: string
  ids: DrawingId[]
}

/** Every drawing of a project, the ground floor first and the roofs over the last storey. */
export function groupsOf(project: Project): Group[] {
  const storeys = storeysOf(project)
  const hasRoofs = Object.values(project.elements).some((element) => element.type === 'roof' && isSloped(element))
  return [
    { name: 'Plans', ids: [...storeys.map(({ id }): DrawingId => `plan:${id}`), ...(hasRoofs ? ['roof-plan' as const] : [])] },
    { name: 'Coupes', ids: Object.keys(project.sections).map((id): DrawingId => `section:${id}`) },
    { name: 'Façades', ids: Object.keys(project.elevations).map((id): DrawingId => `elevation:${id}`) },
  ].filter(({ ids }) => ids.length > 0)
}

/** A drawing with the address of its picture. */
export interface Loaded {
  sheet: Sheet
  url: string
}
export type Known = Loaded | NotYet

/** A replaced picture stays on the screen until the new one is read. */
const READING = 10_000

/** The drawings as they are now. The one that is open comes first, and each stays until its new version is there. */
export function useSheets(groups: Group[], open: DrawingId): ReadonlyMap<DrawingId, Known> {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const kept = useRef(new Map<DrawingId, Known>())
  const [sheets, setSheets] = useState<ReadonlyMap<DrawingId, Known>>(new Map())
  const all = groups.flatMap(({ ids }) => ids)
  const wanted = useRef(all)
  wanted.current = [open, ...all.filter((id) => id !== open)]

  useEffect(() => {
    let isGone = false
    function take(id: DrawingId, sheet: Sheet | NotYet) {
      const old = kept.current.get(id)
      const oldUrl = old && 'url' in old ? old.url : null
      if (isGone || (old && 'sheet' in old && 'svg' in sheet && old.sheet.svg === sheet.svg)) return
      kept.current.set(id, 'missing' in sheet ? sheet : { sheet, url: URL.createObjectURL(new Blob([sheet.svg], { type: 'image/svg+xml' })) })
      setSheets(new Map(kept.current))
      if (oldUrl) setTimeout(() => URL.revokeObjectURL(oldUrl), READING)
    }
    for (const id of wanted.current) desk.ask('sheet', { id }).then((sheet) => take(id, sheet), () => undefined)
    return () => { isGone = true }
  }, [desk, project])

  useEffect(() => {
    const { current } = kept
    return () => current.forEach((one) => { if ('url' in one) URL.revokeObjectURL(one.url) })
  }, [])

  return sheets
}
