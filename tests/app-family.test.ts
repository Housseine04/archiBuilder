import { describe, expect, test } from 'vitest'
import { emptyProject } from '../src/core/empty'
import type { Sheet } from '../src/core/types'
import { canAlign } from '../src/app/sheets/align'
import type { Pen } from '../src/app/sheets/lightbox'
import { paintTag } from '../src/app/sheets/marks'
import { placeOn, type Stand } from '../src/app/visit/start'
import { sampleVilla } from '../src/samples/villa'

/** Small things that an architect meets on the way from a sheet to a visit. */

describe('the texts over a sheet', () => {
  /** A letter is 7 pixels wide here, so that « 1,20 m » takes 42, and its frame 54 × 22. */
  const written = () => {
    const texts: string[] = []
    const pen = { measureText: (text: string) => ({ width: text.length * 7 }), fillRect() {}, strokeRect() {}, fillText: (text: string) => texts.push(text) } as unknown as Pen
    return { texts, pen }
  }
  const plain = (text: string) => ({ text, isStrong: false, isApart: false })

  test('no text covers another one', () => {
    const { texts, pen } = written()
    const there: Parameters<typeof paintTag>[3] = []
    // Three lengths of 100 pixels side by side on one line, and one 10 pixels under the first.
    paintTag(pen, [[0, 0], [100, 0]], plain('1,20 m'), there)
    paintTag(pen, [[100, 0], [200, 0]], plain('0,90 m'), there)
    paintTag(pen, [[0, 10], [100, 10]], plain('2,10 m'), there)
    expect(texts).toEqual(['1,20 m', '0,90 m'])
  })

  test('the same text appears when the sheet is seen from nearer', () => {
    const { texts, pen } = written()
    const there: Parameters<typeof paintTag>[3] = []
    // Three times as near: 30 pixels between the lines, for texts of 22 pixels.
    paintTag(pen, [[0, 0], [300, 0]], plain('1,20 m'), there)
    paintTag(pen, [[0, 30], [300, 30]], plain('2,10 m'), there)
    expect(texts).toEqual(['1,20 m', '2,10 m'])
  })
})

describe('lining up a sheet', () => {
  const sheet = { id: 'one', name: 'Plan', shows: { kind: 'plan', storey: 'ground' }, size: [1000, 800] } as unknown as Sheet

  test('is offered only when something is there to line it up with', () => {
    const project = { ...emptyProject('essai', 'Essai'), sheets: { one: sheet } }
    expect(canAlign(project, sheet)).toBe(false)
    const other: Sheet = { ...sheet, id: 'two', placed: { at: [0, 0], rotation: 0, metresPerPixel: 0.01 } }
    expect(canAlign({ ...project, sheets: { one: sheet, two: other } }, sheet)).toBe(true)
    expect(canAlign({ ...sampleVilla(), sheets: { one: sheet } }, sheet)).toBe(true)
  })
})

describe('a visit', () => {
  test('starts in the room behind the front door, also when the middle of a small room is nearer', () => {
    const room = (minX: number, maxX: number): Stand['boundary'] => [[minX, 0], [maxX, 0], [maxX, 8], [minX, 8]]
    // A study of 3 m and a living room of 12 m, with 0.10 m between them. The door is at x = 4, in the wall under the living room.
    const study: Stand = { storey: 'ground', at: [1.5, 2, 0], boundary: room(0, 3) }
    const living: Stand = { storey: 'ground', at: [9.1, 4, 0], boundary: room(3.1, 15.1) }
    // To the middles: 3.2 m and 6.5 m. To the rooms: 1.02 m and 0.20 m.
    expect(placeOn([study, living], 'ground', null, [4, -0.2])).toEqual(living.at)
  })
})
