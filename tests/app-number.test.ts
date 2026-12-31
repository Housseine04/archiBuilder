import { expect, test } from 'vitest'
import { sampleVilla } from '../src/samples/villa'
import { analyse } from '../src/project'
import { tooLarge, typeset, written } from '../src/app/number'

test('a sentence has the same minus sign as the fields', () => {
  expect(written(-0.3, 'm')).toBe('−0,30')
  const project = sampleVilla()
  project.levels['roof']!.elevation = { status: 'confirmed', value: -5, origin: { kind: 'architect' } }
  // The last storey is at 6,30 m, so its walls would go down to the roof.
  const [text] = analyse(project).warnings.map((warning) => typeset(warning.text)).filter((one) => one.includes('(de 6,30 m à'))
  expect(text).toMatch(/à −\d,\d\d m\)/)
  // A name keeps its hyphen.
  expect(typeset('garde-corps P1-2')).toBe('garde-corps P1-2')
})

test('a number that is a slip of the finger is refused, one of a building is not', () => {
  expect(tooLarge(828, 'm')).toBeNull()
  expect(tooLarge(-25, 'm')).toBeNull()
  expect(tooLarge(99_999_999_999, 'm')).toBe('Cette valeur dépasse 1\u202f000\u00a0m. Est-ce une faute de frappe ?')
  expect(tooLarge(-100_000, 'm')).not.toBeNull()
  expect(tooLarge(1_000_000, 'count')).not.toBeNull()
})
