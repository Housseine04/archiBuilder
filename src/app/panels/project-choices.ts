import type { Command, Project, Settings } from '../../core/types'
import { awaited } from '../plans/before'

/** Something that the project as a whole has to say, and that what is drawn already waits for. */
export interface ProjectChoice {
  id: 'areas' | 'sheets'
  text: string
  note: string
}

/** Not one of them is asked before there is something to measure or to draw. */
export function projectChoices(project: Project): ProjectChoice[] {
  const has = (type: string) => Object.values(project.elements).some((element) => element.type === type)
  const waiting = has('wall') ? awaited(project) : []
  return [
    ...(project.settings.areaRule === null && has('room') ? [{ id: 'areas' as const, text: 'Entre quelles faces mesurer les surfaces des pièces ?', note: 'Elles restent à compléter en attendant.' }] : []),
    ...(waiting.length > 0 ? [{ id: 'sheets' as const, text: "Comment présenter les dessins à l'échelle ?", note: waiting.join(' ') }] : []),
  ]
}

export const giveAreaRule = (rule: NonNullable<Settings['areaRule']>): Command => ({ do: 'settings', field: ['areaRule'], to: rule })
