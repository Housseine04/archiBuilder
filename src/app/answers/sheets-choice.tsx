import type { Project } from '../../core/types'
import { typeset } from '../number'
import { SettingsLink } from '../panels/settings-link'
import { awaited } from '../plans/before'

/** What the drawings at scale wait for in the settings. The core never asks for it, and it is not asked before there is something to draw. */
export const sheetsAwait = (project: Project): string[] =>
  (Object.values(project.elements).some(({ type }) => type === 'wall') ? awaited(project) : [])

export const SheetsChoice = ({ sentences }: { sentences: readonly string[] }) => (
  <ul className="answers-warnings">
    <li>
      <p>Comment présenter les dessins à l'échelle ?</p>
      <p className="note is-quiet">{typeset(sentences.join(' '))}</p>
      <SettingsLink>Compléter les réglages</SettingsLink>
    </li>
  </ul>
)
