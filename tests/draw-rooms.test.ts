import { describe, expect, test } from 'vitest'
import type { Element, Project } from '../src/core/types'
import { pageOf, planDrawing, type Drawing, type Mark } from '../src/draw'
import { drawn, textsOf, withSettings } from './draw-reading'
import { assembly, loop, opening, known, room, storey, straight, unknown, wall } from './plan-building'

describe('a wall whose thickness nobody gave', () => {
  // Inside faces at 0 and 8 m, and at 0 and 5 m. Three walls are 0.30 m thick, the one on the right is unknown.
  const shell = loop([[0, 0], [8, 0], [8, 5], [0, 5]], 'plain', 'left').map((one) => (one.id === 'w2' ? { ...one, assembly: 'party' } : one))
  const plan = (thickness: typeof unknown) => drawn(planDrawing(withSettings(storey(
    [assembly('plain', 0.3), assembly('party', { name: 'pierre', role: 'structure', thickness })],
    [...shell, opening('door', 'w1', known(1), known(0.9), { kind: 'door', sill: known(0) })],
  )), 'ground'))

  test('is never counted as zero: the lengths that end at it are to be completed', () => {
    const { marks } = plan(unknown)
    // Counted as zero, the whole would be 0.30 + 8.00 = 8.30 m, and the last part 8.00 − 1.00 − 0.90 = 6.10 m.
    for (const wrong of ['8,30', '8,00', '6,10']) expect(textsOf(marks, 'dimension'), wrong).not.toContain(wrong)
    expect(textsOf(marks, 'incomplete')).toContain('?')
    // The depth does not depend on it: 0.30 + 5.00 + 0.30.
    expect(textsOf(marks, 'dimension')).toContain('5,60')
  })

  test('has its figures as soon as it is known', () => {
    const { marks } = plan(known(0.4))
    // 0.30 + 8.00 + 0.40.
    expect(textsOf(marks, 'dimension')).toContain('8,70')
    expect(textsOf(marks, 'incomplete')).not.toContain('?')
  })
})

describe('the list of the rooms that are too small for their name', () => {
  /** Storerooms of 1.20 by 1.20 m, twelve in a row, and a hall of 14.40 by 9.00 m above them. */
  const [ACROSS, SIDE, HALL] = [12, 1.2, 9]
  const width = ACROSS * SIDE
  const shop = (count: number): Project => {
    const rows = Math.ceil(count / ACROSS)
    const deep = rows * SIDE
    const rooms = Array.from({ length: count }, (_, i) => ({ ...room(`r${i}`, [(i % ACROSS + 0.5) * SIDE, (Math.floor(i / ACROSS) + 0.5) * SIDE]), name: `Réserve ${i + 1}` }) as Element)
    return storey([assembly('plain', 0.3), assembly('thin', 0.1)], [
      ...loop([[0, 0], [width, 0], [width, deep + HALL], [0, deep + HALL]], 'plain', 'left'),
      ...Array.from({ length: rows }, (_, i) => wall(`across${i}`, straight([0, (i + 1) * SIDE], [width, (i + 1) * SIDE]), 'thin')),
      ...Array.from({ length: Math.min(count, ACROSS - 1) }, (_, i) => wall(`up${i}`, straight([(i + 1) * SIDE, 0], [(i + 1) * SIDE, deep]), 'thin')),
      ...rooms, { ...room('hall', [width / 2, deep + HALL / 2]), name: 'Halle' } as Element,
    ])
  }
  const titleBlock = { project: 'Magasin', client: '', author: '' }
  const planAt = (scale: number, count: number): [Project, Drawing] => {
    const project = withSettings(shop(count), { scales: { plan: scale, section: scale, elevation: scale }, sheetFormat: 'A4', titleBlock, north: known(0) })
    return [project, drawn(planDrawing(project, 'ground'))]
  }
  const names = ({ marks }: Drawing) => marks.filter((mark): mark is Extract<Mark, { kind: 'text' }> => mark.kind === 'text' && mark.text.startsWith('Réserve'))

  test('stands outside the building, and never in a large empty room', () => {
    const [, plan] = planAt(100, 5)
    expect(names(plan)).toHaveLength(5)
    // The hall is 144 by 90 mm on paper: five lines would fit in it. The building goes from −0.30 to 14.70 m, and from −0.30 to 1.20 + 9.00 + 0.30 m, at 10 mm for a metre.
    const inside = names(plan).filter(({ at: [x, y] }) => {
      const [u, v] = [(x - plan.origin[0]) / 10, (y - plan.origin[1]) / 10]
      return u > -0.3 && u < width + 0.3 && v > -0.3 && v < SIDE + HALL + 0.3
    })
    expect(inside).toEqual([])
  })

  // One column of 48 lines of 3.75 mm is 180 mm high, with the plan under it more than any A4 sheet has.
  test.each([200, 250, 500])('leaves the plan on an A4 sheet at 1:%i', (scale) => {
    const [project, plan] = planAt(scale, 48)
    expect(pageOf(project, plan)).not.toHaveProperty('missing')
  })
})
