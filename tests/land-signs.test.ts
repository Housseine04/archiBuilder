import { describe, expect, it } from 'vitest'
import type { Mark, Spot } from '../src/draw/types'
import { contoursOf } from '../src/edit/land/contours'
import { landSigns } from '../src/edit/land/signs'
import { slopesOf } from '../src/edit/land/slopes'
import { apply, type Dig, type Ground, type Project } from '../src/project'
import { above, box, flat, given, held, house, levels, build, open, plot, point, sloped, terrainOf, unknown } from './ground-building'

const withLand = (ground: Ground, start: Project = house) => {
  const result = apply(start, [{ do: 'settings', field: ['ground'], to: ground }], 'architect')
  if (!result.ok) throw new Error(result.reason)
  return result.project
}
/** Ten millimetres for a metre: 1:100. */
const MM = 10
const textsOf = (marks: readonly Mark[]) => marks.flatMap((mark) => (mark.kind === 'text' ? [mark.text] : []))
const sizeOf = (points: readonly Spot[]) => Math.hypot(points[1]![0] - points[0]![0], points[1]![1] - points[0]![1])

/** Level from south to north, it rises by 2 m from west (−20) to east (+20): 0,05 m for each metre. */
const SLOPE: Ground = plot([point('sw', [-20, -20], above(0)), point('nw', [-20, 20], above(0)), point('se', [20, -20], above(2)), point('ne', [20, 20], above(2))])

describe('contour lines', () => {
  it('follow the places of one height', () => {
    const contours = contoursOf(terrainOf(SLOPE), [])
    // 2 m in at most 12 lines: every 0,25 m, which is every 0,25 / 0,05 = 5 m on the plan.
    const inner = contours.filter(({ height }) => height > 0 && height < 2)
    expect(inner.map(({ height }) => height)).toEqual([0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75])
    for (const { height, points } of inner) for (const [x] of points) expect(x).toBeCloseTo(-20 + height / 0.05, 3)
    // One in five is stronger: 1,25 m.
    expect(inner.filter(({ isStrong }) => isStrong).map(({ height }) => height)).toEqual([1.25])
  })

  it('leave the building out', () => {
    const contours = contoursOf(terrainOf(SLOPE), [{ outer: [[-2, -3], [7, -3], [7, 3], [-2, 3]], holes: [] }])
    // The line of 1 m is at x = −20 + 1 / 0,05 = 0, and the building hides it from y = −3 to 3.
    const reach = contours.filter(({ height }) => height === 1).map(({ points }) => points.map(([, y]) => y)).map((ys) => [Math.min(...ys), Math.max(...ys)]).sort(([a], [b]) => a! - b!)
    expect(reach).toHaveLength(2)
    expect(reach[0]![1]).toBeCloseTo(-3)
    expect(reach[1]![0]).toBeCloseTo(3)
  })

  it('are not drawn on land that is flat', () => {
    expect(contoursOf(terrainOf(plot([point('p', [0, 0], above(-0.3))])), []).every(({ height }) => height === -0.3)).toBe(true)
    expect(textsOf(landSigns(withLand(plot([point('p', [-15, -15], above(-0.35))])), MM))).toEqual(['−0,35'])
  })
})

describe('the signs of the land', () => {
  it('writes each height as it was given, and asks for the others', () => {
    const marks = [
      point('a', [-15, -15], above(-0.45)), flat('b', box(12, 0, 16, 3), 0.1),
      { id: 'c', kind: 'point' as const, at: [-15, 15] as const, height: { above: 'zero' as const, value: unknown } },
      { id: 'd', kind: 'point' as const, at: [15, 15] as const, height: { above: 'sea' as const, value: given(62.35) } },
    ]
    const signs = landSigns(withLand(plot(marks.map((mark) => mark as Ground['marks'][number]))), MM)
    expect(textsOf(signs)).toEqual(expect.arrayContaining(['−0,45', '+0,10', '?', '62,35']))
    expect(signs.filter((mark) => mark.kind === 'text' && mark.text === '?').map(({ ink }) => ink)).toEqual(['incomplete'])
  })

  it('draws the limit of the plot to scale', () => {
    const [limit] = landSigns(withLand(plot([])), MM).filter((mark) => mark.kind === 'line')
    // From −20 m to 20 m at 10 mm for a metre.
    expect(limit).toMatchObject({ closed: true, points: [[-200, -200], [200, -200], [200, 200], [-200, 200]] })
  })

  it('says how steep a ramp is, with an arrow that goes up', () => {
    const ramp: Dig = { id: 'r', kind: 'ramp', path: { points: [[18, 14], [8, 14]] }, width: given(3), from: { level: 'zero' }, to: { level: 'zero', offset: given(-1.5) }, left: open, right: open }
    const signs = landSigns(withLand(plot([point('p', [-15, -15], above(0))], [ramp])), MM)
    // 1,50 m in 10 m.
    expect(textsOf(signs)).toEqual(expect.arrayContaining(['15\u202f%', '±0,00', '−1,50']))
    const arrows = signs.flatMap((mark) => (mark.kind === 'line' && mark.ink === 'dimension' && mark.points.length === 2 && mark.points[0]![1] === 140 ? [mark.points] : []))
    expect(arrows).toHaveLength(1)
    // It goes from the low end, at x = 80 mm, to the high one, at 180 mm.
    expect(arrows[0]![0]![0]).toBeLessThan(arrows[0]![1]![0])
  })

  it('draws the retaining walls with their thickness, outside of the bottom', () => {
    const yard: Dig = { id: 'y', kind: 'well', outline: box(2, 8, 7, 11), bottom: { level: 'below' }, sides: [open, held(0.2), held(0.2), held(0.2)] }
    const walls = landSigns(withLand(plot([point('p', [-15, -15], above(0))], [yard])), MM).flatMap((mark) => (mark.kind === 'area' && mark.ink === 'cut-fill' ? mark.rings : []))
    const xs = walls.flat().map(([x]) => x)
    // 2 m − 0,20 m and 7 m + 0,20 m.
    expect([Math.min(...xs), Math.max(...xs)].map((x) => Math.round(x * 100) / 100)).toEqual([18, 72])
  })
})

describe('the ticks of a slope', () => {
  it('go down from the land to the bottom', () => {
    const bank: Dig = { id: 'y', kind: 'well', outline: box(0, 0, 6, 4), bottom: { level: 'zero', offset: given(-1.2) }, sides: [sloped(45), open, open, open] }
    const project = withLand(plot([point('p', [-15, -15], above(0))], [bank]), build([...levels]))
    const [slope, ...more] = slopesOf(project, bank, terrainOf(plot([point('p', [-15, -15], above(0))])).surface, 0.5)
    expect(more).toEqual([])
    // 1,20 m deep at 45°: the slope takes 1,20 m on the plan, south of y = 0.
    for (const [top, foot] of slope!.ticks) {
      expect(sizeOf([top as Spot, foot as Spot])).toBeCloseTo(1.2)
      expect(top[1]).toBeCloseTo(-1.2)
      expect(foot[1]).toBeCloseTo(0)
    }
    // Every 0,50 m along 6 m.
    expect(slope!.ticks).toHaveLength(12)
  })
})
