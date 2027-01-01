import { expect, test } from 'vitest'
import { directionOf, wrongSide } from '../src/app/panels/offsets'
import { questions } from '../src/core'
import { propose } from '../src/reading'
import { after, emptyVilla, groundLines, kept } from './reading-villa'

const project = after(emptyVilla(), propose(emptyVilla(), [kept('plan0', groundLines())]).commands, 'claude')
const asked = (text: string) => questions(project).find((question) => question.text.includes(text))!

test('a question about the underside of a floor says from where it is measured, and which way', () => {
  const question = asked('« Dessous des planchers »')
  expect(directionOf(project, question)).toBe('À partir du niveau « R+1 » : négatif en dessous, positif au-dessus.')
  const { id } = question.concerns[0]!
  // The walls stop 30 cm under the floor of R+1: -0,30. With 0,30 they would stand 30 cm above it.
  expect(wrongSide(id, 0.3)).toBe("C'est une hauteur sous le niveau : tapez −0,30 pour 0,30 m en dessous.")
  expect(wrongSide(id, -0.3)).toBeNull()
  expect(wrongSide('parapet', 0.3)).toBeNull()
})

test('nothing of the kind is said of a size or of a level', () => {
  expect(directionOf(project, asked('en mètres par rapport au niveau 0,00'))).toBeNull()
  expect(directionOf(project, asked("la hauteur d'allège"))).toBeNull()
})
