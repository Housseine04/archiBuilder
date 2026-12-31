import { find, known } from '../core/values'
import type { Id, Project, RoomShape } from '../project'
import type { Scene } from '../view/types'

/** What the viewer has to know about the building beside its volumes. */
export function sceneOf(project: Project, rooms: ReadonlyMap<Id, RoomShape>): Scene {
  const storeys = Object.values(project.storeys).map(({ id, name, order, level }) => ({ id, name, order, elevation: known(find(project.levels, level)?.elevation) ?? null }))
  const heights = new Map(storeys.map(({ id, elevation }) => [id, elevation]))
  return {
    storeys,
    finishes: Object.values(project.finishes),
    rooms: Object.values(project.elements).flatMap((element) => {
      if (element.type !== 'room') return []
      const { id, name = 'Pièce', storey, at } = element
      const elevation = heights.get(storey)
      // Without the level of its floor, a room has no place in 3D.
      if (elevation === null || elevation === undefined) return []
      const { area = null, boundary = null } = rooms.get(id) ?? {}
      return [{ id, name, storey, area, at: [at[0], at[1], elevation] as const, boundary: boundary?.outer ?? null }]
    }),
    north: known(project.settings.north) ?? null,
    location: project.settings.location,
  }
}
