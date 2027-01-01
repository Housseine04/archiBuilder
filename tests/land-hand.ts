import { createLandBoard, type LandPart } from '../src/edit/land'
import { partsOf } from '../src/edit/land/parts'
import type { Touch } from '../src/edit/types'
import { known } from '../src/core/values'
import { createSession, type Command, type Dig, type Id, type LandMark, type Point, type Project } from '../src/project'

/** Zoomed in, lengths keep to 1 cm. */
const CLOSE = 0.05

/** A hand on the plan of the land of a project. */
export function landOn(start: Project) {
  const session = createSession(start)
  const before = session.history().length
  const board = createLandBoard(session.project, (label, commands: Command[]) => {
    const result = session.run(commands, { author: 'architect', label })
    if (result.ok) board.update(session.project)
    return result.ok ? null : result.reason
  })
  board.setStorey('ground')
  const touch = (at: Point): Touch => ({ at, reach: CLOSE })
  return {
    board, session,
    /** Touches the plan and lets go at the same place, once for each point. */
    tap(...points: Point[]) {
      for (const at of points) {
        board.down(touch(at))
        board.up(touch(at))
      }
    },
    /** One stroke, by small steps. */
    drag(from: Point, to: Point) {
      board.down(touch(from))
      for (const part of [0.3, 0.7, 1]) board.move(touch([from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part]))
      board.up(touch(to))
    },
    press: (at: Point) => board.down(touch(at)),
    move: (at: Point) => board.move(touch(at)),
    release: (at: Point) => board.up(touch(at)),
    hint: () => board.state().hint,
    plot: () => session.project.settings.ground?.outline.points,
    marks: () => session.project.settings.ground?.marks ?? [],
    digs: () => session.project.settings.ground?.digs ?? [],
    part: <T extends LandMark | Dig>(id: Id | null) => partsOf(session.project).find((part: LandPart) => part.id === id) as T,
    /** What the architect did, oldest first. */
    steps: () => session.history().slice(before).filter(({ undone }) => !undone).map(({ label }) => label),
    undo() {
      session.undo()
      board.update(session.project)
    },
  }
}

export const heightOfMark = (mark: LandMark | undefined) => mark && known(mark.height.value)
