import type { CroquisId, Id, Project } from '../../core/types'
import type { CroquisSheet, Neighbour } from '../../croquis'
import type { Page } from '../../draw'
import { createDigger } from '../../ground/volume'
import type { Shape } from '../../shapes'

/** What the croquis ask to the worker, and what it answers. */
export interface CroquisAsks {
  croquis: { ask: { id: CroquisId; neighbours: readonly Neighbour[] }; answer: CroquisSheet }
}

/** Pages of a PDF. */
export interface CroquisOrder {
  ids: readonly CroquisId[]
  neighbours: readonly Neighbour[]
}

/** Nothing of it is loaded until a croquis is asked for. */
export function createCroquis(project: () => Project, shapes: () => ReadonlyMap<Id, Shape>) {
  /** The same list until it changes: every message brings another copy of it. */
  let beside: readonly Neighbour[] = []
  const load = async () => (await import('../../croquis')).createStudio(shapes, await createDigger(), () => beside)
  let studio: ReturnType<typeof load> | null = null

  function open(neighbours: readonly Neighbour[]) {
    if (JSON.stringify(neighbours) !== JSON.stringify(beside)) beside = neighbours
    return (studio ??= load())
  }

  return {
    sheet: async ({ id, neighbours }: CroquisAsks['croquis']['ask']) => (await open(neighbours)).sheet(project(), id),
    /** None as long as the project says nothing of its sheets. */
    async pages({ ids, neighbours }: CroquisOrder): Promise<Page[]> {
      const { page } = await open(neighbours)
      return ids.flatMap((id) => page(project(), id) ?? [])
    },
  }
}
