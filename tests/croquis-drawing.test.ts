import { describe, expect, test } from 'vitest'
import { CROQUIS, tracesOf } from '../src/croquis'
import { writtenLines } from '../src/croquis/lettering'
import { walkFrom } from '../src/croquis/route'
import { stretches } from '../src/croquis/clip'
import { FIELD } from '../src/croquis/sketch'
import { sampleVilla } from '../src/samples/villa'
import { after, building, given, set } from './core-sample'
import { croquisOf, strokesOf, withChoices } from './croquis-house'

/** The villa is drawn several times. */
const SLOW = 90_000
const villa = sampleVilla()

describe('the hand', () => {
  test('draws the same building in the same way, and another number in another way', () => {
    expect(strokesOf(croquisOf(villa, 'angle'))).toEqual(strokesOf(croquisOf(villa, 'angle')))
    const other = strokesOf(croquisOf(withChoices(villa, { hand: { seed: 2 } }), 'angle'))
    expect(other).not.toEqual(strokesOf(croquisOf(villa, 'angle')))
  }, SLOW)

  test('a window that moves is drawn again, and the rest stays as it was', () => {
    // The window of the study, 0.70 m from the corner, goes 0.30 m further.
    const moved = after(villa, [set('ground-south-1', ['position'], given(1))])
    for (const id of ['angle', 'facades'] as const) {
      const [before, now] = [strokesOf(croquisOf(villa, id)), new Set(strokesOf(croquisOf(moved, id)))]
      const kept = before.filter((stroke) => now.has(stroke)).length / before.length
      expect(kept, id).toBeGreaterThan(0.9)
      expect(kept, id).toBeLessThan(1)
    }
  }, SLOW)

  test('every tool draws every croquis inside its field', () => {
    for (const tool of ['ink', 'pencil', 'felt'] as const) {
      for (const id of CROQUIS) {
        const places = tracesOf(croquisOf(withChoices(villa, { hand: { tool, looseness: 1 } }), id)).flatMap((trace) => (trace.kind === 'line' ? trace.points : trace.rings.flat()))
        expect(places.length, `${tool} ${id}`).toBeGreaterThan(500)
        const outside = places.filter(([x, y]) => !(x > -1 && x < FIELD.width + 1 && y > -1 && y < FIELD.height + 1))
        expect(outside, `${tool} ${id}`).toEqual([])
      }
    }
  }, SLOW)
})

describe('strokes over a surface', () => {
  const square = (from: number, to: number): [number, number][] => [[from, from], [to, from], [to, to], [from, to]]

  test('follow each other at the same distance and stop at what stays white', () => {
    // A square of 10 with strokes 1 apart: 10 strokes of 10. A hole of 4 takes 4 × 4 away.
    const along = (list: ReturnType<typeof stretches>) => list.reduce((total, [a, b]) => total + Math.hypot(b[0] - a[0], b[1] - a[1]), 0)
    const look = { angle: 0, step: 1, origin: [0, 0] as const }
    expect(stretches([square(0, 10)], [], look)).toHaveLength(10)
    expect(along(stretches([square(0, 10)], [], look))).toBeCloseTo(100, 6)
    expect(along(stretches([square(0, 10)], [[square(3, 7)]], look))).toBeCloseTo(84, 6)
    // Two names that overlap take their place away only once: 2 to 7 is 5 × 5.
    expect(along(stretches([square(0, 10)], [[square(2, 6)], [square(3, 7)], [square(2, 7)]], look))).toBeCloseTo(75, 6)
  })

  test('a side that lies on a stroke gives no endless one', () => {
    for (const [a, b] of stretches([[[0, 0.5], [10, 0.5 + 1e-15], [10, 5], [0, 5]]], [], { angle: 0, step: 1, origin: [0, 0] })) {
      expect([...a, ...b].every(Number.isFinite)).toBe(true)
    }
  })
})

test('one walks through the door, and not through the wall', () => {
  // Two rooms of 4 × 4 m, with a door of 1 m near the far end of the wall between them.
  const room = (x: number) => ({ outer: [[x, 0], [x + 4, 0], [x + 4, 4], [x, 4]] as [number, number][], holes: [] })
  const door = { outer: [[4, 2.8], [4.2, 2.8], [4.2, 3.8], [4, 3.8]] as [number, number][], holes: [] }
  const way = walkFrom([1, 0.5], [room(0), door, room(4.2)]).to([7, 0.5])!
  const crossing = way.find(([x]) => x > 4)!
  expect(crossing[1]).toBeGreaterThan(2)
  expect(walkFrom([1, 0.5], [room(0), room(4.2)]).to([7, 0.5])).toBeNull()
})

test('a figure stays on the line of its unit', () => {
  for (const width of [20, 30, 40, 50]) {
    for (const line of writtenLines('Soleil : 8 h 10 le 21 déc., emprise 168 m²', 3, width)) expect(line).not.toMatch(/^(m²|h|déc)|\d$(?<!10)|:$.*^/)
  }
})

test('the storeys of a high building stand side by side, each with its area', () => {
  const tower = after(building(6), [{ do: 'settings', field: ['areaRule'], to: 'finished-faces' }])
  const { notes } = croquisOf(tower, 'plans')
  // Inside 9.60 × 7.60 m, less a partition of 0.10 m: 9.50 × 7.60 = 72.2 m² on each storey.
  const areas = notes.filter(({ text }) => text === '72 m² de pièces')
  expect(areas).toHaveLength(6)
  const places = areas.map(({ box }) => `${Math.round(box.minX)} ${Math.round(box.minY)}`)
  expect(new Set(places).size).toBe(6)
}, SLOW)
