import { describe, expect, test } from 'vitest'
import { answersTo, questions, type Command, type Project } from '../src/core'
import { add, after, given } from './core-sample'
import { calm, face, length } from './disputed-building'

/** In a yard: a room of 5,00 m by 3,00 m inside walls of 0,20 m, whose paths are on their outside faces, with a floor and a flat roof, and a partition of 0,10 m in it. */
const wall = (id: string, from: readonly [number, number], to: readonly [number, number], assembly = 'shell', line = 'right'): Command => add('elements', {
  id, type: 'wall', storey: 'S0', name: id, path: { points: [from, to] }, line, external: true, assembly, base: { level: 'yard' }, top: { level: 'yard', offset: given(2) },
})
const plate = (id: string, type: 'slab' | 'roof', corners: readonly [number, number, number, number], top: number): Command => {
  const [left, low, right, high] = corners
  return add('elements', {
    id: id.replace(' ', '-'), type, storey: 'S0', name: id, outline: { points: [[left, low], [right, low], [right, high], [left, high]] }, holes: [], assembly: 'floor', top: { level: 'yard', offset: given(top) },
    ...(type === 'roof' && { slopes: {} }),
  })
}
const cabin = (...more: Command[]): Project => after(calm(), [
  add('assemblies', { id: 'shell', name: 'Coque', layers: [{ name: 'Bois', role: 'structure', thickness: given(0.2) }] }),
  wall('Sud', [40, 0], [45.4, 0]), wall('Est', [45.4, 0], [45.4, 3.4]), wall('Nord', [45.4, 3.4], [40, 3.4]), wall('Ouest', [40, 3.4], [40, 0]),
  wall('Cloison', [43, 0.2], [43, 3.2], 'light', 'centre'),
  plate('Plancher', 'slab', [40.2, 0.2, 45.2, 3.2], 0), plate('Toit plat', 'roof', [40, 0, 45.4, 3.4], 2.2), ...more,
])
const labels = (project: Project, about: string, value: number) => {
  const question = questions(project).find(({ text }) => text.includes(about))!
  return answersTo(project, question.id, value).map(({ label }) => label.split(' : ')[1])
}

describe('an answer says what it leaves behind', () => {
  test('the floor and the roof whose edge was on the face of a wall that goes', () => {
    // 5,40 m are built from outside to outside, and 5,35 m are written.
    const project = cabin(length('total', 5.35, face('Est', 'right'), face('Ouest', 'right')))
    expect(labels(project, 'Est', 5.35)).toEqual([
      'le mur « Ouest » se déplace de 5 cm vers la droite, mais la dalle « Plancher » et le toit « Toit plat » restent en place',
      'le mur « Est » se déplace de 5 cm vers la gauche, mais la dalle « Plancher » et le toit « Toit plat » restent en place',
    ])
  })

  test('only the floor when the inside face alone goes', () => {
    const project = cabin(length('thick', 0.25, face('Est', 'left'), face('Est', 'right')))
    expect(labels(project, 'Est', 0.25)).toEqual(['la couche « Bois » gagne 5 cm (0,25 m), dans les 4 éléments de cette composition, mais la dalle « Plancher » reste en place'])
  })

  test('nothing for a wall that no floor touches', () => {
    // 2,75 m from the inside face of the west wall to the partition: 43 − 0,05 − 40,20.
    const project = cabin(length('room', 2.7, face('Ouest', 'left'), face('Cloison', 'left')))
    expect(labels(project, 'Cloison', 2.7)).toEqual([
      'le mur « Cloison » se déplace de 5 cm vers la gauche',
      'le mur « Ouest » se déplace de 5 cm vers la droite, mais la dalle « Plancher » et le toit « Toit plat » restent en place',
    ])
  })

  test('the wall that a shorter one no longer touches', () => {
    // The partition is 3,00 m long from face to face. Shorter by 3 cm, it leaves a gap of 3 cm at one of its ends.
    const project = cabin(length('long', 2.97, face('Cloison', 'path', 'start'), face('Cloison', 'path', 'end')))
    expect(labels(project, 'Cloison', 2.97)).toEqual([
      'le mur « Cloison » perd 3 cm en haut du plan, mais le mur « Cloison » ne touche plus le mur « Nord »',
      'le mur « Cloison » perd 3 cm en bas du plan, mais le mur « Cloison » ne touche plus le mur « Sud »',
    ])
  })
})
