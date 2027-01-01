import { describe, expect, test } from 'vitest'
import type { Point, Project, Roof, RoofDormer } from '../src/core'
import { roofNow } from '../src/app/roofs/built'
import { eavesOf } from '../src/app/roofs/eaves'
import { facesOf } from '../src/app/roofs/faces'
import { frontOf } from '../src/app/roofs/dormer-front'
import { treeOf } from '../src/app/roofs/hidden'
import { PLAN, planOf, touched } from '../src/app/roofs/plan'
import { profileOf, reachOf } from '../src/app/roofs/profile'
import { sheetOf } from '../src/app/roofs/slope-sheet'
import { numbersOn, partAt, PICTURE, turning, viewOf, type Hold } from '../src/app/roofs/view'
import { given } from './core-sample'
import { pitched, roofed, unknown } from './roofed-house'

const window = { kind: 'window', id: 'w', side: 0, position: given(1.5), up: given(1), width: given(0.8), length: given(1.2) } as const
const dormer: RoofDormer = { kind: 'dormer', id: 'd', side: 0, position: given(6), up: given(1), width: given(2), height: given(1.5), walls: given(0.15), slopes: { sides: given(30) } }

const house = (own: Record<string, unknown> = {}) => {
  const project = roofed([pitched(own)])
  const roof = project.elements.roof as Roof
  return { project, roof, now: roofNow(project, roof) }
}
const from = ({ project, roof, now }: ReturnType<typeof house>, azimuth: number) => {
  const faces = facesOf(project, roof, now)
  return { faces, drawn: viewOf(treeOf(faces), faces, azimuth), roof, azimuth }
}
const middle = (points: readonly Point[]): Point => [points.reduce((sum, [x]) => sum + x, 0) / points.length, points.reduce((sum, [, y]) => sum + y, 0) / points.length]

describe('the roof from above', () => {
  // 10.00 × 6.00 m in the 260 × 180 units that the numbers leave free: 26 units for a metre, in the middle of 340 × 260.
  const at = (x: number, y: number): Point => [PLAN.width / 2 + (x - 5) * 26, PLAN.height / 2 - (y - 3) * 26]
  const plan = (own: Record<string, unknown> = {}) => {
    const { project, roof, now } = house(own)
    return planOf(project, roof, now)
  }

  test('has the sides where a hand finds them', () => {
    const own = plan({ openings: [window] })
    expect(own.scale).toBeCloseTo(26, 9)
    // On the line of side 1, on the number of side 2, in the slopes of sides 1 and 3.
    expect(touched(own, at(3, 0.1))).toBe(0)
    expect(touched(own, own.sides[1]!.number)).toBe(1)
    expect(touched(own, at(3, 1.9))).toBe(0)
    expect(touched(own, at(3, 4))).toBe(2)
    // Far from everything it is the whole roof again.
    expect(touched(own, [2, 2])).toBeNull()
  })

  test('gives an opening before the slope around it', () => {
    // At 45°, 1.00 to 2.20 m in the slope are 0.71 to 1.56 m in plan.
    expect(touched(plan({ openings: [window] }), at(1.9, 1.13))).toBe('w')
  })

  test('marks an opening that the roof cannot have there', () => {
    // 1.20 m from 3.50 m goes past the 4.24 m of the slope.
    const own = plan({ openings: [window, { ...window, id: 'high', position: given(5), up: given(3.5) }] })
    expect(own.openings.map(({ id, isOut }) => [id, isOut])).toEqual([['w', false], ['high', true]])
  })

  test('keeps its slopes readable: none is written on an opening, no number on another one', () => {
    const own = plan({ openings: [{ ...window, position: given(4.6), up: given(0.3) }] })
    const [x, y] = own.sides[0]!.text
    const { ring } = own.openings[0]!
    expect(Math.min(...ring.map((point) => Math.hypot(point[0] - x, point[1] - y)))).toBeGreaterThan(18)
    expect(Math.abs(y - own.sides[0]!.points[0]![1])).toBeLessThan(40)

    const wing = plan({ outline: { points: [[0, 0], [12, 0], [12, 5], [6, 5], [6, 10], [0, 10]] }, slopes: Object.fromEntries([0, 1, 2, 3, 4, 5].map((side) => [side, given(38)])) })
    const numbers = wing.sides.map(({ number }) => number)
    numbers.forEach((a, i) => numbers.slice(i + 1).forEach((b) => expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(24)))
  })

  test('shows the sides of a roof that is not built yet', () => {
    const own = plan({ slopes: { 0: unknown, 2: given(45) } })
    expect(own.sides.map(({ isWaiting }) => isWaiting)).toEqual([true, false, false, false])
    expect(own.sides.map(({ slope }) => slope)).toEqual([null, null, 45, null])
    expect(own.lines).toEqual([])
  })
})

describe('the roof in volume', () => {
  const sides = (view: ReturnType<typeof from>) => new Set(view.drawn.map(({ of }) => of))

  test('shows what is in front, and hides what is behind', () => {
    const own = house({ openings: [window, dormer] })
    // From the south one sees the slope of side 1 with its openings, from the north only that of side 3.
    expect([...sides(from(own, -90))]).toEqual(expect.arrayContaining([0, 'w', 'd']))
    expect(sides(from(own, 90)).has('w')).toBe(false)
    expect(numbersOn(...args(from(own, -90))).map(({ side }) => side)).toEqual([0])
    expect(numbersOn(...args(from(own, -45))).map(({ side }) => side)).toEqual([0, 1])
    expect(numbersOn(...args(from(own, 135))).map(({ side }) => side)).toEqual([2, 3])
  })

  test('gives what one touches: a window over its slope', () => {
    const view = from(house({ openings: [window] }), -90)
    const pane = view.drawn.find(({ of }) => of === 'w')!
    expect(partAt(view.drawn, middle(pane.shapes[0]!))).toBe('w')
    expect(partAt(view.drawn, [PICTURE.width / 2, PICTURE.height / 2])).toBe(0)
    expect(partAt(view.drawn, [1, 1])).toBeNull()
  })

  test('stays in its picture from everywhere', () => {
    const own = house({ openings: [dormer], sides: { 0: { overhang: given(0.8) } } })
    for (let azimuth = 0; azimuth < 360; azimuth += 45) {
      for (const [x, y] of from(own, azimuth).drawn.flatMap(({ shapes }) => shapes.flat())) {
        expect(x).toBeGreaterThan(0)
        expect(x).toBeLessThan(PICTURE.width)
        expect(y).toBeGreaterThan(0)
        expect(y).toBeLessThan(PICTURE.height)
      }
    }
  })

  test('turns under a hand that moves, and not under one that only touches', () => {
    const start: Hold = { x: 100, azimuth: 302, hasTurned: false }
    const touch = turning(start, 104)
    expect([touch.azimuth, touch.hold.hasTurned]).toEqual([302, false])
    const moved = turning(touch.hold, 200)
    // 100 pixels at 0.55° each.
    expect(moved.azimuth).toBeCloseTo(302 - 55, 9)
    // Back at its start, it still is a hand that turns.
    expect(turning(moved.hold, 100)).toMatchObject({ azimuth: 302, hold: { hasTurned: true } })
  })

  test('is a plate with its walls when it is flat', () => {
    const view = from(house({ slopes: {} }), -45)
    expect(numbersOn(...args(view)).map(({ side }) => side)).toEqual([0, 1])
    expect(view.drawn.some(({ looks }) => looks === 'roof')).toBe(true)
  })
})

describe('the pictures of the values', () => {
  const values = (measures: Array<{ name: string; value: number | null }>) => Object.fromEntries(measures.map(({ name, value }) => [name, value]))

  test('a side cut through, with what is unknown in its place', () => {
    const { project, roof, now } = house({ sides: { 0: { overhang: given(0.5), upper: { height: given(1), slope: unknown } } } })
    expect(now.is).toBe('waiting')
    const { measures, bend } = profileOf(project, roof, 0, 3)
    expect(values(measures)).toEqual({ slope: 45, overhang: 0.5, height: 1, upper: null })
    expect(bend).not.toBeNull()
  })

  test('a slope goes as far as it is built', () => {
    const { roof, now } = house()
    // To the ridge, in the middle of the 6.00 m.
    expect(reachOf(roof, 0, now.is === 'built' ? now.made.surfaces[0]! : [])).toBeCloseTo(3, 6)
  })

  test('an opening in its slope, seen from outside', () => {
    const { project, roof, now } = house({ openings: [window] })
    const sheet = sheetOf(project, roof, now, roof.openings![0]!)!
    const [low, high] = [sheet.own[0]!, sheet.own[2]!]
    const scale = (high[0] - low[0]) / 0.8
    // Side 1 starts on the left: 1.50 m to the window, which is 1.20 m long.
    expect(low[0] - sheet.base[0][0]).toBeCloseTo(1.5 * scale, 6)
    expect(low[1] - high[1]).toBeCloseTo(1.2 * scale, 6)
    expect(sheet.base[0][1] - low[1]).toBeCloseTo(1 * scale, 6)
    expect(sheet.isWaiting).toBe(false)
  })

  test('an opening whose place is unknown is dashed, and its figures are question marks', () => {
    const { project, roof, now } = house({ openings: [{ ...window, up: unknown }] })
    const sheet = sheetOf(project, roof, now, roof.openings![0]!)!
    expect(sheet.isWaiting).toBe(true)
    expect([sheet.measures.up.value, sheet.measures.position.value]).toEqual([null, 1.5])
  })

  test('the front of a dormer', () => {
    const { project } = house()
    const front = frontOf(project as Project, { ...dormer, slopes: { sides: given(45) }, window: { position: given(0.5), sill: given(0.3), width: given(1), height: unknown, panels: 2 } })
    // At 45° over 2.00 m, its own ridge is 1.00 m over its walls of 1.50 m.
    const [foot, , eaves, ridge] = front.face
    expect((foot![1] - ridge![1]) / (foot![1] - eaves![1])).toBeCloseTo(2.5 / 1.5, 6)
    expect([...front.waiting]).toEqual(['tall'])
    expect(front.bars).toHaveLength(1)
  })

  test('the low edge is upright, or at right angles to the slope', () => {
    const layers = [{ role: 'finish', thickness: 0.05 }, { role: 'structure', thickness: undefined }] as const
    const across = (cut: 'plumb' | 'square') => {
      const { edge: [top, foot] } = eavesOf(layers, 30, cut)
      return (Math.atan2(foot[0] - top[0], foot[1] - top[1]) * 180) / Math.PI
    }
    expect(across('plumb')).toBeCloseTo(0, 6)
    expect(across('square')).toBeCloseTo(30, 6)
    expect(eavesOf(layers, 30, 'plumb').bands.map(({ isWaiting }) => isWaiting)).toEqual([false, true])
  })
})

function args({ drawn, faces, roof, azimuth }: ReturnType<typeof from>) {
  return [drawn, faces, roof, azimuth] as const
}
