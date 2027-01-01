import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { sampleVilla } from '../src/samples/villa'
import { analyse } from '../src/project'
import { DOUBT, isDoubtful, tooLarge, typeset, written, type Range } from '../src/app/number'
import { Doubt } from '../src/app/parts/doubt'
import { NumberField } from '../src/app/parts/number-field'

test('a sentence has the same minus sign as the fields', () => {
  expect(written(-0.3, 'm')).toBe('−0,30')
  const project = sampleVilla()
  project.levels['roof']!.elevation = { status: 'confirmed', value: -5, origin: { kind: 'architect' } }
  // The last storey is at 6,30 m, so its walls would go down to the roof.
  const [text] = analyse(project).warnings.map((warning) => typeset(warning.text)).filter((one) => one.includes('(de 6,30\u00a0m à'))
  expect(text).toMatch(/à −\d,\d\d\u00a0m\)/)
  // A name keeps its hyphen.
  expect(typeset('garde-corps P1-2')).toBe('garde-corps P1-2')
})

test('a number is never cut from its unit, nor an hour from its « à »', () => {
  expect(typeset('3,10 m')).toBe('3,10\u00a0m')
  expect(typeset('laisse 316 × 271 mm, ou')).toBe('laisse 316\u00a0×\u00a0271\u00a0mm, ou')
  expect(typeset("Des pièces de 25,60 m² et 2 murs, aujourd'hui à 05:31")).toBe("Des pièces de 25,60\u00a0m² et 2 murs, aujourd'hui à\u00a005:31")
})

test('a number that is a slip of the finger is refused, one of a building is not', () => {
  expect(tooLarge(828, 'm')).toBeNull()
  expect(tooLarge(-25, 'm')).toBeNull()
  expect(tooLarge(99_999_999_999, 'm')).toBe('Cette valeur dépasse 1\u202f000\u00a0m. Est-ce une faute de frappe ?')
  expect(tooLarge(-100_000, 'm')).not.toBeNull()
  expect(tooLarge(1_000_000, 'count')).not.toBeNull()
})

test('a height of 320 or a thickness of 40 was more likely meant in centimetres, and a high building is not asked', () => {
  expect([isDoubtful(320, 'm', DOUBT.size), isDoubtful(40, 'm', DOUBT.thickness), isDoubtful(-250, 'm', DOUBT.level)]).toEqual([true, true, true])
  expect([isDoubtful(3.2, 'm', DOUBT.size), isDoubtful(0.4, 'm', DOUBT.thickness), isDoubtful(62, 'm', DOUBT.level)]).toEqual([false, false, false])
  // The length of a wall has no such limit, and neither has an angle.
  expect([isDoubtful(85, 'm', undefined), isDoubtful(45, 'deg', DOUBT.size)]).toEqual([false, false])
})

test('the unit of an empty field is there before one types', () => {
  const field = (unit: 'm' | 'count') => renderToStaticMarkup(createElement(NumberField, { label: 'Hauteur', value: null, unit, empty: 'Plus tard', onChange: () => null }))
  expect(field('m')).toMatch(/placeholder="Plus tard".*<span aria-hidden="true">m<\/span>/)
  expect(field('count')).not.toContain('<span aria-hidden')
})

test('the question about centimetres proposes the figure in metres, and the typed one as long as it is possible', () => {
  const answers = (value: number, range: Range) => [...renderToStaticMarkup(createElement(Doubt, { value, range, onAnswer: () => undefined })).matchAll(/<button[^>]*>([^<]*)/g)].map(([, text]) => text)
  // A storey of 320 m is above the 100 m that the core accepts, one of 25 m is not.
  expect(answers(320, DOUBT.size)).toEqual(['3,20\u00a0m'])
  expect(answers(25, DOUBT.size)).toEqual(['0,25\u00a0m', '25,00\u00a0m'])
  expect(answers(40, DOUBT.thickness)).toEqual(['0,40\u00a0m'])
})
