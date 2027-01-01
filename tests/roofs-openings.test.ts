import { describe, expect, test } from 'vitest'
import type { Point } from '../src/core'
import { aboveCeiling, heightAt } from '../src/roofs'
import { buildRoof } from '../src/roofs/build'
import type { DormerForm, WindowForm } from '../src/roofs/types'
import { build, form, heights, length } from './roofs-sample'
import { extent, isClosed, volume } from './shapes-building'

/** Two slopes of 45° whose ridge is 4 m above the edge, 0.20 m thick. */
const POINTS: Point[] = [[0, 0], [10, 0], [10, 8], [0, 8]]
const SIDES = [45, null, 45, null]
const DEPTH = 0.2 * Math.SQRT2
const WHOLE = 80 * DEPTH

const roof = (own: { windows?: WindowForm[]; dormers?: DormerForm[] }) => build(POINTS, SIDES, { layers: [0.2], ...own })
/** One metre inwards of the edge. */
const window: WindowForm = { id: 'w', name: 'la fenêtre de toit « Bain »', side: 0, position: 2, up: Math.SQRT2, width: 0.8, length: 1.2 }
const dormer: DormerForm = { id: 'd', name: 'la lucarne « Nord »', side: 0, position: 4, up: Math.SQRT2, width: 2, height: 1.5, walls: 0.15, front: null, sides: null, overhang: 0 }

describe('a roof window', () => {
  test('leaves a hole at right angles to the slope', () => {
    const { layers, windows } = roof({ windows: [window] })
    expect(isClosed(layers[0]!)).toBe(true)
    expect(volume(layers[0]!)).toBeCloseTo(WHOLE - 0.8 * 1.2 * 0.2, 4)
    const { outside, inside } = windows[0]!
    const along = (from: readonly number[], to: readonly number[]) => Math.hypot(...to.map((value, axis) => value - from[axis]!))
    expect([along(outside[0], outside[1]), along(outside[1], outside[2]), along(outside[0], inside[0])]).toEqual([0.8, 1.2, 0.2].map((value) => expect.closeTo(value, 6)))
    // 1 m inwards, 1 m above the edge, and 0.2 m deeper at 45°.
    expect(outside[0]).toEqual([2, 1, 4].map((value) => expect.closeTo(value, 6)))
    expect(inside[0]).toEqual([2, 1 + DEPTH / 2, 4 - DEPTH / 2].map((value) => expect.closeTo(value, 6)))
  })

  test('on the second slope of a mansard is measured along both', () => {
    const side = { slope: 60, upper: { from: 3, slope: 30 } }
    // The first slope is 3 ÷ sin 60° = 3.464 m long, then 0.536 m remain: 3 + 0.536 × sin 30° = 3.268 m above the edge.
    const { windows, left } = build(POINTS, [side, null, side, null], { layers: [0.2], windows: [{ ...window, up: 4 }, { ...window, id: 'both', up: 3 }] })
    expect(windows[0]!.outside[0][2]).toBeCloseTo(6.268, 3)
    expect(left).toEqual(['la fenêtre de toit « Bain » est à cheval sur deux pentes'])
  })
})

describe('a dormer', () => {
  test('with a flat roof: its walls go from the slope to its ceiling', () => {
    const { dormers: [made], layers, ceiling } = roof({ dormers: [dormer] })
    const { front, cheeks, layers: own } = made!
    // Top 2.5 m above the edge, so it meets the slope 2.5 m inwards, and its ceiling 2.3 m.
    // The front is 1.30 m high outside and 1.15 m inside, over 0.15 m. Each cheek is a triangle of 1.15 by 1.15 m.
    expect(volume(front)).toBeCloseTo(2 * 0.15 * (1.3 + 1.15) / 2, 4)
    expect(volume(cheeks)).toBeCloseTo(2 * 0.15 * 1.15 * 1.15 / 2, 4)
    // 0.20 m thick, 1.50 m deep at the top and 1.30 m at the bottom.
    expect(volume(own[0]!)).toBeCloseTo(2 * 0.2 * (1.5 + 1.3) / 2, 4)
    // The hole between the cheeks goes from behind the front to the ceiling: 1.15 m at full depth, then a triangle.
    expect(volume(layers[0]!)).toBeCloseTo(WHOLE - 1.7 * (1.15 * DEPTH + DEPTH ** 2 / 2), 4)
    expect([front, cheeks, ...own, ...layers].every(isClosed)).toBe(true)
    // Under the dormer, beside it, and behind it.
    const places: Point[] = [[5, 1.5], [3, 1.5], [5, 3]]
    expect(places.map((point) => heightAt(ceiling, point))).toEqual([5.3, 4.5 - DEPTH, 6 - DEPTH].map((value) => expect.closeTo(value, 6)))
    expect(made!.face.map(([x, , z]) => [x, Number(z.toFixed(6))])).toEqual([[4, 4], [6, 4], [6, 5.3], [4, 5.3]])
  })

  test('whose front is in line with the edge of the roof is the same one, a metre further out', () => {
    const [back, edge] = [Math.SQRT2, 0].map((up) => roof({ dormers: [{ ...dormer, up }] }))
    expect(edge!.left).toEqual([])
    const volumes = ({ layers, dormers: [made] }: ReturnType<typeof roof>) => [...layers, made!.front, made!.cheeks, ...made!.layers].map((solid) => volume(solid))
    expect(volumes(edge!)).toEqual(volumes(back!).map((value) => expect.closeTo(value, 4)))
    expect([extent(edge!.dormers[0]!.front).y, [...edge!.layers, edge!.dormers[0]!.front, edge!.dormers[0]!.cheeks].every(isClosed)]).toEqual([[0, 0.15], true])
  })

  test('with two slopes: its ridge goes back to the slope of the roof', () => {
    const { dormers: [made], layers } = roof({ dormers: [{ ...dormer, sides: 30 }] })
    // The edge of its roof is 2.5 m above the edge of the other, its ridge 1 × tan 30° higher, and as far back.
    const ridge = 2.5 + Math.tan(Math.PI / 6)
    expect(heights(made!, 'ridge')).toEqual([3 + ridge, 3 + ridge].map((value) => Number(value.toFixed(3))))
    expect(length(made!.lines.find(({ kind }) => kind === 'ridge')!)).toBeCloseTo(ridge - 1, 6)
    expect(made!.lines.filter(({ kind }) => kind === 'valley').map(length)).toEqual(Array.from({ length: 2 }, () =>
      expect.closeTo(Math.hypot(1, ridge - 2.5, ridge - 2.5), 6)))
    expect([...made!.layers, made!.front, made!.cheeks, ...layers].every(isClosed)).toBe(true)
  })

  test.each([['one slope', { front: 20 }], ['three slopes', { front: 30, sides: 30 }], ['an overhang', { sides: 30, overhang: 0.2 }]])('with %s is closed', (_, own) => {
    const made = roof({ dormers: [{ ...dormer, ...own }] })
    const all = [...made.layers, ...made.dormers.flatMap(({ layers, front, cheeks }) => [...layers, front, cheeks]), aboveCeiling(made, 20)]
    expect([all.length, all.every(isClosed), all.every((solid) => volume(solid) > 0)]).toEqual([5, true, true])
    expect(extent(made.dormers[0]!.front).x).toEqual([4, 6])
  })
})

test('the roof is drawn without the openings that have no place in it, and says why', () => {
  const answer = buildRoof(form(POINTS, SIDES, {
    layers: [0.2],
    windows: [window, { ...window, id: 'high', length: 4.5 }, { ...window, id: 'gable', side: 1 }, { ...window, id: 'over', position: 2.4 }],
    dormers: [dormer, { ...dormer, id: 'low', position: 7, height: 0.1 }, { ...dormer, id: 'thick', position: 7, walls: 1 }, { ...dormer, id: 'steep', position: 7, front: 50 }],
  }))
  expect(answer.ok && answer.made.left).toEqual([
    'la fenêtre de toit « Bain » dépasse de son versant',
    'la fenêtre de toit « Bain » est sur un côté courbe ou sans pente',
    'la fenêtre de toit « Bain » chevauche la fenêtre de toit « Bain »',
    "la lucarne « Nord » est trop basse pour l'épaisseur de son toit",
    'la lucarne « Nord » a des murs qui occupent toute sa largeur',
    'la lucarne « Nord » doit avoir une pente plus faible que celle du toit qui la porte',
  ])
  expect(answer.ok && [answer.made.windows.length, answer.made.dormers.length, answer.made.layers.every(isClosed)]).toEqual([1, 1, true])
})
