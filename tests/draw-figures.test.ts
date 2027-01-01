import { describe, expect, test } from 'vitest'
import { chain, stopsOf } from '../src/draw/chain'
import { between, printed, printedWithin } from '../src/draw/figures'
import { textsOf } from './draw-reading'

/** The figures of a chain of dimensions, as an architect adds them up. */

const inCentimetres = (figures: readonly number[]) => figures.map((figure) => Math.round(figure * 1000) / 10)
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)

describe('figures to the centimetre', () => {
  test('what is printed adds up to the printed total', () => {
    // 1.334 + 1.334 + 1.334 = 4.002 m, printed 4.00. Rounded alone, each part is 1.33 and they make 3.99.
    expect(inCentimetres(printed([1.334, 1.334, 1.334]))).toEqual([134, 133, 133])
    // 1.337 × 3 = 4.011, printed 4.01. Rounded alone: 1.34 × 3 = 4.02.
    expect(inCentimetres(printed([1.337, 1.337, 1.337]))).toEqual([133, 134, 134])
  })

  test('the length that is the furthest from its figure takes what is left', () => {
    // 2.004 + 3.001 + 1.000 = 6.005, and 6.00 + 0.01 printed for the whole: 2.004 becomes 2.01, and 1.00 stays as it was given.
    expect(inCentimetres(printed([2.004, 3.001, 1], 6.01))).toEqual([201, 300, 100])
  })

  test('a half centimetre is kept where a length is exactly that', () => {
    // A wall of 14.5 cm between rooms of 3.00 m: 3.00 + 0.145 + 3.00 = 6.145.
    expect(inCentimetres(printed([3, 0.145, 3]))).toEqual([300, 14.5, 300])
    // Two walls of 14.5 cm: 3.00 + 0.145 + 2.00 + 0.145 = 5.29.
    const two = printed([3, 0.145, 2, 0.145])
    expect(inCentimetres(two)).toEqual([300, 14.5, 200, 14.5])
    expect(sum(two)).toBeCloseTo(5.29, 9)
    // Beside an oblique part of 1.4142 m: 1.4142 + 0.145 = 1.5592, printed 1.56. What is left falls on the oblique part.
    expect(inCentimetres(printed([Math.SQRT2, 0.145]))).toEqual([141.5, 14.5])
  })

  test('a longer chain is the sum of the shorter one, part by part', () => {
    // Breaks at 0, 2.004 and 4.008, a window from 0.7 to 1.337. Whole 4.01. Parts 2.00 and 2.01, or the other way round.
    const breaks = [0, 2.004, 4.008]
    const parts = printed(between(breaks))
    const all = printedWithin([0, 0.7, 1.337, 2.004, 4.008], breaks, parts)
    expect(sum(parts)).toBeCloseTo(4.01, 9)
    expect(sum(all.slice(0, 3))).toBeCloseTo(parts[0]!, 9)
    expect(all[3]).toBeCloseTo(parts[1]!, 9)
    expect(inCentimetres(all)[0]).toBe(70)
  })

  test('whatever the lengths are, the sum is right to half a centimetre and no figure is more than one away', () => {
    for (let round = 0; round < 500; round++) {
      // The golden ratio spreads the lengths evenly between 2 cm and 5 m.
      const lengths = Array.from({ length: 1 + (round % 12) }, (_, i) => 0.02 + (((round * 12 + i) * 0.6180339887) % 1) * 5)
      const figures = printed(lengths)
      expect(Math.abs(sum(figures) - sum(lengths))).toBeLessThan(0.00501)
      figures.forEach((figure, i) => expect(Math.abs(figure - lengths[i]!)).toBeLessThan(0.0101))
    }
  })
})

describe('the stops of a chain', () => {
  const place = { at: [0, 0], direction: [1, 0], reach: 3 } as const

  test('two stops at one place make one, and the end of the chain stays', () => {
    // The last jamb stands 3 mm before the end of the wall: the wall ends at 5.000, not at 4.997.
    expect(stopsOf([0, 1.2, 4.997, 5])).toEqual([0, 1.2, 5])
    expect(stopsOf([0, 0.003, 5])).toEqual([0, 5])
    expect(textsOf(chain([0, 1.2, 4.997, 5], 20, place))).toEqual(['1,20', '3,80'])
  })

  test('no part is printed as nothing', () => {
    // 6 mm is the smallest part that is printed, as one centimetre.
    expect(textsOf(chain([0, 2, 2.006, 5], 20, place))).toEqual(['2,00', '0,01', '2,99'])
    expect(textsOf(chain([0, 2, 2.004, 5], 20, place))).toEqual(['2,00', '3,00'])
  })
})
