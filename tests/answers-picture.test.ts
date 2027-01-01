import { describe, expect, test } from 'vitest'
import { pictureOf, type Picture } from '../src/app/answers/picture'
import { waysOf } from '../src/app/answers/ways'
import type { Command, Point } from '../src/core'
import { analyse } from '../src/project'
import { incompleteVilla } from '../src/samples/villa'
import { quiet } from './answers-sample'
import { after, set, unknown } from './core-sample'
import { chain, disputed, edge, face, height, length, shown } from './disputed-building'

const SIZE = { width: 340, height: 196 }
/** Two places of a path are written to a tenth of a pixel. */
const PIXEL = 0.2

function looked(commands: Command[], value: number | null = null, which = 0): Picture {
  const project = after(quiet(), commands)
  const [question] = analyse(project).questions
  const way = value === null ? undefined : waysOf(project, question!, value)[which]
  return pictureOf(project, question!, { value, after: way?.after ?? null }, SIZE)!
}
const long = ({ from, to }: { from: Point; to: Point }) => Math.hypot(to[0] - from[0], to[1] - from[1])
const figures = ({ dims }: Picture) => dims.map(({ text }) => text)

describe('a length in plan', () => {
  const room = [length('r', 4.05, face('west0', 'path'), face('partition0', 'left'))]

  test('is drawn as it is built, and nothing moves before an answer', () => {
    const picture = looked(room)
    expect(figures(picture)).toEqual(['3,95'])
    expect(picture.arrows).toEqual([])
    expect(picture.was + picture.now).toBe('')
    expect(picture.asked).not.toBe('')
  })

  test('shows the wall where it was and where it goes, with how far', () => {
    const [before, partition, outside] = [looked(room), looked(room, 4.05, 0), looked(room, 4.05, 1)]
    expect(figures(partition)).toEqual(['4,05'])
    expect(partition.arrows).toMatchObject([{ text: '10 cm', towards: [1, 0] }])
    expect(outside.arrows).toMatchObject([{ text: '10 cm', towards: [-1, 0] }])
    expect(partition.was).not.toBe('')
    expect(partition.now).not.toBe('')
    // At the scale of the picture: 340 px for 3,95 m and 28 % of it on each side, then for the 4,05 m of both places.
    expect(long(before.dims[0]!)).toBeCloseTo((3.95 * 340) / (3.95 * 1.56), 0)
    expect(long(partition.dims[0]!)).toBeCloseTo((4.05 * 340) / (4.05 * 1.56), 0)
  })

  test('of a row, shows every part, and moves only what the answer moves', () => {
    const row = [length('a01', 3.3, face('a0', 'path'), face('a1', 'path')), length('a12', 3.7, face('a1', 'path'), face('a2', 'path')), chain('a', 7, ['a01', 'a12'])]
    const asked = looked(row)
    expect(figures(asked)).toEqual(['3,30', '3,70', '3,00', '4,00'])
    expect(asked.names.map(({ text }) => text)).toEqual(['Sur la feuille', 'Dans la maquette'])
    const followed = looked(row, 7)
    expect(figures(followed)).toEqual(['3,30', '3,70'])
    expect(followed.arrows).toMatchObject([{ text: '30 cm' }])
  })

  test('stands outside of the wall that holds a window', () => {
    const { dims: [dim], arrows } = looked([length('w', 1.6, edge('window1', 'start'), edge('window1', 'end'))], 1.6)
    expect(dim).toMatchObject({ text: '1,60' })
    // Outdoors is under the south wall. The two feet go up to it.
    expect(dim!.feet).toHaveLength(2)
    for (const [wall, figure] of dim!.feet) expect(figure[1]).toBeGreaterThan(wall[1])
    expect(arrows[0]!.at[1]).toBeGreaterThan(dim!.from[1])
  })
})

describe('a height', () => {
  test('between levels goes up with the level, and says its new place', () => {
    const picture = looked([height('h', 3.2, 'L2', 'L3')], 3.2)
    expect(figures(picture)).toEqual(['3,20'])
    expect(picture.arrows).toMatchObject([{ text: '15 cm' }])
    expect(picture.arrows[0]!.towards[1]).toBeCloseTo(-1, 6)
    // 6,10 + 3,20 = 9,30.
    expect(picture.names).toContainEqual(expect.objectContaining({ text: 'Toiture +9,30', tone: 'new' }))
    expect(picture.names).toContainEqual(expect.objectContaining({ text: 'R+2 +6,10', tone: 'quiet' }))
  })

  test('of a sill is cut through the window', () => {
    const picture = looked([set('window0', ['sill'], shown(0.9, 1))], 1)
    expect(figures(picture)).toEqual(['1,00'])
    expect(picture.arrows).toMatchObject([{ text: '10 cm' }, ])
    expect(picture.newLines).not.toBe('')
  })
})

describe('figures that disagree with each other', () => {
  test('stand one above the other, with what is missing between them', () => {
    const picture = looked([height('m1', 2, 'mast0', 'mast1'), height('m2', 2.5, 'mast1', 'mast2'), chain('mast', 4.7, ['m1', 'm2'], 'section')])
    expect(figures(picture)).toEqual(['4,70', '2,00', '2,50'])
    expect(picture.names.map(({ text }) => text)).toContain('écart 20 cm')
    // 340 px less 15 px on each side are 310 px for 4,70 m: 0,20 m are 13,2 px.
    const [from, to] = /M([\d.]+) [\d.]+H([\d.]+)/.exec(picture.apart)!.slice(1).map(Number)
    expect(to! - from!).toBeCloseTo((0.2 * 310) / 4.7, 1)
    expect(Math.abs(long(picture.dims[0]!) - 310)).toBeLessThan(PIXEL)
  })
})

describe('a layer', () => {
  test('is as thick as its part of the wall', () => {
    const picture = looked([set('insulation', ['value'], shown(0.16, 0.2), 'globals')], 0.2)
    expect(figures(picture)).toContain('0,20')
    const wide = Object.fromEntries(picture.dims.map((dim) => [dim.text, long(dim)]))
    expect(wide['0,20']!).toBeGreaterThan(wide['0,19']!)
  })
})

describe('what is not known yet', () => {
  test('is a sign with a question mark, and no figure is suggested', () => {
    const { dims } = looked([set('window0', ['sill'], unknown)])
    expect(dims).toMatchObject([{ text: '?' }])
  })

  test('is drawn in the building as soon as it is typed', () => {
    const picture = looked([set('window0', ['sill'], unknown)], 0.95)
    expect(figures(picture)).toEqual(['0,95'])
  })

  test('stays a sign, with the figure, while the building still misses another one', () => {
    const project = after(quiet(), [set('window0', ['sill'], unknown), set('window0', ['width'], unknown)])
    const question = analyse(project).questions.find(({ id }) => id.includes('sill'))!
    const [way] = waysOf(project, question, 0.95)
    expect(pictureOf(project, question, { value: 0.95, after: way!.after }, SIZE)?.dims).toMatchObject([{ text: '0,95 m' }])
  })
})

test('the ground is drawn on the side of level 0,00 where its height is', () => {
  const house = quiet()
  const project = { ...house, settings: { ...house.settings, groundLevel: unknown } }
  const question = analyse(project).questions.find(({ setting }) => setting?.[0] === 'groundLevel')!
  const groundAt = (value: number) => pictureOf(project, question, { value, after: null }, SIZE)!
  /** The figure stands between the ground and ±0,00, whose name is on the other side of its line. */
  const readAt = (value: number) => {
    const { dims: [dim], names: [zero] } = groundAt(value)
    return { text: dim!.text, isOver: Math.max(dim!.from[1], dim!.to[1]) < zero!.at[1] }
  }
  expect([readAt(-1.2), readAt(1.2)]).toEqual([{ text: '−1,20', isOver: false }, { text: '+1,20', isOver: true }])
  // At the level itself there is nothing to measure.
  expect(groundAt(0)).toMatchObject({ dims: [], names: [{ text: '±0,00' }] })
})

test('every question of a building has a picture, before and after an answer', () => {
  for (const project of [disputed(), incompleteVilla()]) {
    for (const question of analyse(project).questions) {
      expect(pictureOf(project, question, { value: null, after: null }, SIZE), question.text).not.toBeNull()
      const value = question.candidates[0]?.value
      if (value === undefined) continue
      for (const way of waysOf(project, question, value)) {
        const picture = pictureOf(project, question, { value, after: way.after }, SIZE)!
        // Nothing of it is out of the paper, and no figure went wrong.
        expect(JSON.stringify(picture), question.text).not.toMatch(/NaN|null/)
        for (const { from, to } of picture.dims) for (const [x, y] of [from, to]) {
          expect(x, question.text).toBeGreaterThanOrEqual(0)
          expect(x, question.text).toBeLessThanOrEqual(SIZE.width)
          expect(y, question.text).toBeGreaterThanOrEqual(0)
          expect(y, question.text).toBeLessThanOrEqual(SIZE.height)
        }
      }
    }
  }
}, 60_000)
