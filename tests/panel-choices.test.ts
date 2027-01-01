import { expect, test } from 'vitest'
import { giveAreaRule, projectChoices } from '../src/app/panels/project-choices'
import { emptyDraft, started } from '../src/app/projects/start'
import { emptyProject } from '../src/core'
import type { Command, Project } from '../src/core/types'
import { projectRooms } from '../src/plan'
import { sampleVilla } from '../src/samples/villa'
import { add, after, given } from './core-sample'

const settings = (field: string, to: unknown): Command => ({ do: 'settings', field: [field], to })

test('what the settings leave open is asked as soon as something drawn waits for it', () => {
  // A name is enough to begin: nothing is asked while nothing is drawn.
  const start = started('p', { ...emptyDraft(emptyProject('', '').settings), name: 'Atelier', above: 1 }, null) as Project
  expect(projectChoices(start)).toEqual([])
  const [storey] = Object.values(start.storeys)
  const [assembly] = Object.values(start.assemblies)
  const walled = after(start, [
    { do: 'set', in: 'assemblies', id: assembly!.id, field: ['layers', 0, 'thickness'], to: given(0.3) },
    add('elements', { id: 'w', type: 'wall', storey: storey!.id, path: { points: [[0, 0], [5, 0], [5, 4], [0, 4], [0, 0]] }, assembly: assembly!.id, line: 'left', external: true, base: { level: storey!.level }, top: { level: storey!.level, offset: given(2.5) } }),
    add('elements', { id: 'r', type: 'room', storey: storey!.id, name: 'Atelier', at: [2, 2], use: 'interior' }),
  ])
  expect(projectChoices(walled).map(({ text }) => text)).toEqual(['Entre quelles faces mesurer les surfaces des pièces ?', "Comment présenter les dessins à l'échelle ?"])
  expect(projectChoices(walled)[1]!.note).toContain('Complétez le cartouche : projet, client et auteur.')

  // The red « surface à compléter » goes with the answer.
  expect(projectRooms(walled).get('r')?.area ?? null).toBeNull()
  const measured = after(walled, [giveAreaRule('finished-faces')])
  expect(projectRooms(measured).get('r')?.area ?? null).not.toBeNull()
  expect(projectChoices(measured).map(({ id }) => id)).toEqual(['sheets'])
})

test('a project whose settings are complete has nothing left to choose', () => {
  expect(projectChoices(sampleVilla())).toEqual([])
  expect(projectChoices(after(sampleVilla(), [settings('titleBlock', null)])).map(({ id }) => id)).toEqual(['sheets'])
})
