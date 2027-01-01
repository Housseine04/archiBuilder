import { describe, expect, test } from 'vitest'
import type { Command, Point } from '../src/core'
import { analyse } from '../src/project'
import { add, after, given } from './core-sample'
import { calm, face, length } from './disputed-building'

/** In a yard: a wall of 5,00 m that goes north, and another one that starts 4,00 m east of its foot and ends 5,00 m east of its top. */
const wall = (id: string, name: string, from: Point, to: Point): Command => add('elements', {
  id, type: 'wall', storey: 'S0', name, path: { points: [from, to] }, line: 'centre', external: false, assembly: 'light', base: { level: 'yard' }, top: { level: 'yard', offset: given(2) },
})
const yard = after(calm(), [wall('straight', 'Droit', [40, 0], [40, 5]), wall('slanted', 'Biais', [44, 0], [45, 5])])

const found = (...commands: Command[]) => {
  const [was, now] = [yard, after(yard, commands)].map(analyse)
  const isNew = <T extends { id: string }>(before: readonly T[]) => ({ id }: T) => !before.some((one) => one.id === id)
  return { warnings: now!.warnings.filter(isNew(was!.warnings)).map(({ text }) => text), questions: now!.questions.filter(isNew(was!.questions)) }
}
const written = (id: string, value: number, along?: number) => length(id, value, face('straight', 'path'), face('slanted', 'path'), 'plan', along)
const SAID = 'La distance écrite entre le mur « Droit » et le mur « Biais » est de 6,00 m, mais la maquette donne de 4,00 m à 5,00 m, car ces murs sont de biais : à vérifier.'

describe('a length written between two walls that are not parallel', () => {
  test('is told when they are nowhere that far from each other', () => {
    expect(found(written('a', 6)).warnings).toEqual([SAID])
    expect(found(written('a', 6, 0)).warnings).toEqual([SAID])
  })

  test('agrees with the model when it is somewhere between them', () => {
    expect(found(written('a', 4.5))).toEqual({ warnings: [], questions: [] })
    // 5 mm more than the greatest distance: as written figures do everywhere, it holds within 1 cm.
    expect(found(written('a', 5.005)).warnings).toEqual([])
  })

  test('is asked for when it is written twice, with what the model has and what an answer moves', () => {
    const { questions, warnings } = found(written('a', 4.2), written('b', 4.6))
    expect(questions.map(({ text }) => text)).toEqual([
      'La distance entre le mur « Droit » et le mur « Biais » est écrite avec des valeurs différentes : 4,20 m et 4,60 m (écart de 0,40 m). La maquette donne de 4,00 m à 5,00 m, car ces murs sont de biais. Quelle distance retenir ?',
    ])
    expect(questions[0]!.candidates.map(({ label }) => label)).toEqual([expect.stringMatching(/^4,20 m.* : rien ne bouge$/), expect.stringMatching(/^4,60 m.* : rien ne bouge$/)])
    expect(warnings).toEqual([])
  })

  test('still counts for the walls around it once one of its figures is chosen', () => {
    const asked = after(yard, [written('a', 4.2), written('b', 6)])
    const question = analyse(asked).questions.find(({ text }) => text.includes('« Biais »'))!
    const answered = after(asked, [{ do: 'answer', question: question.id, value: 6 }])
    expect(analyse(answered).warnings.map(({ text }) => text)).toContain(SAID.replace('écrite', 'retenue'))
  })
})
