import type { Command, Ground, Project, Question } from '../src/core'
import { analyse } from '../src/project'
import { after, given } from './core-sample'
import { calm } from './disputed-building'

/** An invented building about which nothing is asked. */
export const quiet = (): Project => after(calm(), [
  { do: 'settings', field: ['areaRule'], to: 'finished-faces' }, { do: 'settings', field: ['stairsInRooms'], to: true }, { do: 'settings', field: ['groundLevel'], to: given(-0.15) },
])

/** A plot of 40 m by 40 m. */
export const landOf = (marks: Ground['marks']): Command =>
  ({ do: 'settings', field: ['ground'], to: { outline: { points: [[-20, -20], [20, -20], [20, 20], [-20, 20]] }, digs: [], marks } })

/** The building with a few things changed, and the only question that they raise. */
export function only(commands: Command[]): { project: Project; question: Question } {
  const project = after(quiet(), commands)
  const { questions: [question, ...others] } = analyse(project)
  if (!question || others.length > 0) throw new Error(`Not one question: ${[question, ...others].map((one) => one?.text).join('\n')}`)
  return { project, question }
}
