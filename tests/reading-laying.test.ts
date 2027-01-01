import { expect, test } from 'vitest'
import { layingFor } from '../src/app/reading/laying'
import { propose } from '../src/reading'
import { after, emptyVilla, groundLines, kept, sectionLines, southLines } from './reading-villa'

/** An A2 sheet of 594 mm is 3000 pixels wide: at 1:50 it covers 0.594 × 50 = 29.70 m, at 1:100 twice as much. */
const covers = (metresPerPixel: number) => 3000 * metresPerPixel

test('a reading full of written figures offers the sheet its scale and its place', () => {
  const start = emptyVilla()
  const plan = kept('plan0', groundLines())
  const read = after(start, propose(start, [plan]).commands, 'claude')
  const laying = layingFor(read, plan)!
  expect(laying.text).toBe('Les cotes lues donnent son échelle, et sa place sous le dessin.')
  expect(laying.action).toBe("Caler d'après la lecture")
  expect(covers(laying.to.metresPerPixel)).toBeCloseTo(29.7, 0)
  const laid = after(read, [{ do: 'set', in: 'sheets', id: 'plan0', field: ['placed'], to: laying.to }])
  expect(layingFor(laid, plan)).toBeNull()
})

test('a section and a façade get their scale from their reading too', () => {
  const start = emptyVilla()
  for (const [reading, width] of [[kept('coupe', sectionLines()), 29.7], [kept('sud', southLines()), 59.4]] as const) {
    const laying = layingFor(start, reading)!
    expect(laying.action).toBe("Donner l'échelle d'après la lecture")
    expect(Math.abs(covers(laying.to.metresPerPixel) - width)).toBeLessThan(width * 0.01)
    const scaled = after(start, [{ do: 'set', in: 'sheets', id: reading.sheet, field: ['placed'], to: laying.to }])
    expect(layingFor(scaled, reading)).toBeNull()
  }
})

test('nothing is offered by a reading without figures, or for a sheet that shows nothing known yet', () => {
  const start = emptyVilla()
  const bare = kept('plan0', groundLines().split('\n').filter((line) => !line.startsWith('cote')).join('\n'))
  expect(layingFor(start, bare)).toBeNull()
  const unknown = after(start, [{ do: 'set', in: 'sheets', id: 'plan0', field: ['shows'], to: { kind: 'unknown' } }])
  expect(layingFor(unknown, kept('plan0', groundLines()))).toBeNull()
})
