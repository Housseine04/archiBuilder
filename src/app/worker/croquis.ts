import type { CroquisId, Id, Project } from '../../core/types'
import type { CroquisSheet } from '../../croquis'
import type { Shape } from '../../shapes'

/** What the croquis ask to the worker, and what it answers. */
export interface CroquisAsks {
  croquis: { ask: { id: CroquisId }; answer: CroquisSheet }
}

/** Nothing of it is loaded until a croquis is asked for. */
export function createCroquis(project: () => Project, shapes: () => ReadonlyMap<Id, Shape>) {
  const load = async () => (await import('../../croquis')).createStudio(shapes)
  let studio: ReturnType<typeof load> | null = null
  return {
    croquis: async ({ id }: CroquisAsks['croquis']['ask']) => (await (studio ??= load())).sheet(project(), id),
  }
}
