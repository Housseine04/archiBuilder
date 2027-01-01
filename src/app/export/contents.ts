import { useEffect, useState } from 'react'
import { useWorkshop } from '../context'
import type { DrawingId, Group } from '../plans/sheets'
import type { Asks } from '../worker/messages'

type Made = Asks['sheet']['answer']

export interface Contents {
  /** The drawings that have a sheet. */
  drawings: DrawingId[]
  /** What the file holds: "2 plans, 1 coupe, 3 vues 3D, 7 croquis". Empty when it would hold nothing. */
  words: string
  /** What it does not hold, with the first reason of each: « Plans » says the rest. */
  left: string[]
}

/** What one file with every drawing, `views` pictures and the croquis really holds. Without a volume there are none of the last two. */
export function contentsOf(groups: readonly Group[], made: ReadonlyMap<DrawingId, Made>, { views, croquis }: { views: number; croquis: number }): Contents {
  const isReady = (id: DrawingId) => !('missing' in made.get(id)!)
  const ready = groups.map(({ name, ids }) => ({ name: name.toLowerCase(), ids: ids.filter(isReady) })).filter(({ ids }) => ids.length > 0)
  const waiting = [...made.values()].flatMap((one) => ('missing' in one ? [`${one.title} : ${'tooLarge' in one ? `trop grand pour ${one.tooLarge.format}` : one.missing[0]}`] : []))
  return {
    drawings: ready.flatMap(({ ids }) => ids),
    words: [
      ...ready.map(({ name, ids }) => `${ids.length} ${ids.length > 1 ? name : name.replace(/s$/, '')}`),
      ...(views > 0 ? [`${views} ${views > 1 ? 'vues' : 'vue'} 3D`] : []),
      ...(croquis > 0 ? [`${croquis} croquis`] : []),
    ].join(', '),
    left: [...waiting, ...(views > 0 ? [] : ["Vues 3D et croquis : Aucune partie visible n'a encore de volume."])],
  }
}

/** Every drawing as it is now, or null until each one is known. */
export function useMade(groups: readonly Group[]): ReadonlyMap<DrawingId, Made> | null {
  const { desk } = useWorkshop()
  const [made, setMade] = useState<ReadonlyMap<DrawingId, Made> | null>(null)
  const ids = groups.flatMap((group) => group.ids).join()
  useEffect(() => {
    let isGone = false
    const all = ids === '' ? [] : ids.split(',') as DrawingId[]
    Promise.all(all.map(async (id) => [id, await desk.ask('sheet', { id })] as const)).then((answers) => { if (!isGone) setMade(new Map(answers)) }, () => undefined)
    return () => { isGone = true }
  }, [desk, ids])
  return made
}
