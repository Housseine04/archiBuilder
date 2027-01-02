import { questions, warnings } from './core'
import type { Id, Project, Question, Warning } from './core'
import { buriedOpenings, doorsInTheAir, terracesOnBuried } from './ground/buried'
import { projectRooms, type RoomShape } from './plan'
import { neededBy } from './plan/needed'
import { planWarnings } from './plan/warnings'
import { openWalls } from './shapes/open-walls'
import { lowStairs } from './view/headroom'

/** The way into the project for the app, the connector and the tests. */
export * from './core'
export * from './plan'
export { tables, type Cell, type Table } from './tables'

/** What the architect has to look at, with every room measured. `questions` and `warnings` alone do not know the areas. */
export function analyse(project: Project): { questions: Question[]; warnings: Warning[]; rooms: Map<Id, RoomShape> } {
  const rooms = projectRooms(project)
  const areas = new Map([...rooms].map(([id, { area }]) => [id, area]))
  return {
    questions: questions(project, areas, neededBy(project, rooms)),
    warnings: [
      ...warnings(project), ...planWarnings(project, rooms), ...buriedOpenings(project), ...lowStairs(project),
      ...openWalls(project), ...doorsInTheAir(project), ...terracesOnBuried(project),
    ],
    rooms,
  }
}
