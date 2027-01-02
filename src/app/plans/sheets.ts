import { useEffect, useRef, useState } from 'react'
import { storeysOf } from '../../core/storeys'
import type { Drawing, NotYet } from '../../draw'
import type { Project } from '../../project'
import { isSloped } from '../../shapes/roofs'
import { useDesk, useWorkshop } from '../context'
import type { Sheet, Unfit } from '../worker/messages'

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

/** Sections and façades draw the ground of the maps: on a screen that shows nothing else of the surroundings, their file is read all the same. */
export function useMaps(): void {
  const workshop = useWorkshop()
  const isSomewhere = useDesk((state) => state.project.settings.around !== undefined)
  useEffect(() => {
    if (!isSomewhere) return
    let isGone = false
    void import('../around/own').then(({ openAround }) => { if (!isGone) workshop.own(openAround) }, () => undefined)
    return () => { isGone = true }
  }, [workshop, isSomewhere])
}

/** A drawing with the address of its picture. */
export interface Loaded {
  sheet: Sheet
  url: string
}
/** Without a sheet, and to be seen all the same. */
export interface TooLarge extends NotYet {
  tooLarge: Loaded & { format: string }
}
export type Known = Loaded | NotYet | TooLarge

export const pictureOf = (known: Known): Loaded | null => ('sheet' in known ? known : 'tooLarge' in known ? known.tooLarge : null)

/** A replaced picture stays on the screen until the new one is read. */
const READING = 10_000

/** The drawings as they are now. The one that is open comes first, and each stays until its new version is there. */
export function useSheets(groups: Group[], open: DrawingId): ReadonlyMap<DrawingId, Known> {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  // The ground can follow the project a little later, when the maps beside it are read: sections and façades are then asked again.
  const land = useDesk((state) => state.land)
  const kept = useRef(new Map<DrawingId, Known>())
  const [sheets, setSheets] = useState<ReadonlyMap<DrawingId, Known>>(new Map())
  const all = groups.flatMap(({ ids }) => ids)
  const wanted = useRef(all)
  wanted.current = [open, ...all.filter((id) => id !== open)]

  useEffect(() => {
    let isGone = false
    const loaded = (sheet: Sheet): Loaded => ({ sheet, url: URL.createObjectURL(new Blob([sheet.svg], { type: 'image/svg+xml' })) })
    function take(id: DrawingId, made: Sheet | NotYet | Unfit) {
      const old = kept.current.get(id)
      const oldUrl = old && pictureOf(old)?.url
      if (isGone || (old && 'sheet' in old && 'svg' in made && old.sheet.svg === made.svg)) return
      kept.current.set(id, 'svg' in made ? loaded(made) : 'tooLarge' in made ? { ...made, tooLarge: { ...loaded(made.tooLarge.sheet), format: made.tooLarge.format } } : made)
      setSheets(new Map(kept.current))
      if (oldUrl) setTimeout(() => URL.revokeObjectURL(oldUrl), READING)
    }
    for (const id of wanted.current) desk.ask('sheet', { id }).then((sheet) => take(id, sheet), () => undefined)
    return () => { isGone = true }
  }, [desk, project, land])

  useEffect(() => {
    const { current } = kept
    return () => current.forEach((one) => {
      const picture = pictureOf(one)
      if (picture) URL.revokeObjectURL(picture.url)
    })
  }, [])

  return sheets
}
