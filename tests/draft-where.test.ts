import { describe, expect, test } from 'vitest'
import { paintOverlay } from '../src/app/draft/overlay'
import { barAt, besideAll, boxAround, overlap } from '../src/app/draft/where'
import { toScreen, whole } from '../src/app/draft/view'
import type { Entry, Overlay } from '../src/edit/types'
import { sampleVilla } from '../src/samples/villa'

const SIZE = { width: 1000, height: 800 }
const BAR = { width: 300, height: 54 }

describe('the bar of the selection', () => {
  test('stands above it, in its middle', () => {
    // Middle at (400 + 600) / 2 = 500, minus half of the bar: 350. 400 − 26 − 54 = 320.
    expect(barAt({ left: 400, top: 400, right: 600, bottom: 500 }, BAR, SIZE, [500, 450])).toEqual([350, 320])
  })

  test('goes under it when there is no room above, except where the hand is', () => {
    const around = { left: 400, top: 40, right: 600, bottom: 100 }
    expect(barAt(around, BAR, SIZE, null)).toEqual([350, 126])
    expect(barAt(around, BAR, SIZE, [500, 70])).toEqual([350, 8])
    expect(barAt(around, BAR, SIZE, [900, 70])).toEqual([350, 126])
  })

  test('leaves the figures beside it readable', () => {
    const around = { left: 400, top: 400, right: 600, bottom: 500 }
    // Without the figure the bar ends at 400 − 26 = 374, over a figure that goes from 360 to 384: 360 − 6 − 54 = 300.
    expect(barAt(around, BAR, SIZE, null, [{ left: 480, right: 530, top: 360, bottom: 384 }])).toEqual([350, 300])
    // A figure beside the bar changes nothing.
    expect(barAt(around, BAR, SIZE, null, [{ left: 700, right: 750, top: 360, bottom: 384 }])).toEqual([350, 320])
  })

  test('stays on the plan beside its edges', () => {
    expect(barAt({ left: -50, top: 400, right: 20, bottom: 420 }, BAR, SIZE, null)).toEqual([8, 320])
    expect(barAt({ left: 980, top: 400, right: 1100, bottom: 420 }, BAR, SIZE, null)).toEqual([692, 320])
    // What is selected is further down than what is seen.
    expect(barAt({ left: 400, top: 2000, right: 600, bottom: 2100 }, BAR, SIZE, null)).toEqual([350, 738])
  })

<<<<<<< ours
  test('on a phone it stands beside the choice of the storey, and not on it', () => {
    // 390 pixels wide, with a bar of 240. Above a wall from 65 to 295 it would go from 60 to 300, and the storey starts at 390 − 130 = 260.
    const [phone, bar] = [{ width: 390, height: 510 }, { width: 240, height: 54 }]
    // 134 − 26 − 54 = 54, which is as high as that choice. It ends where it starts: 260 − 240 = 20.
    expect(barAt({ left: 65, right: 295, top: 134, bottom: 138 }, bar, phone, null)).toEqual([20, 54])
    // Lower down nothing is in its way: (65 + 295 − 240) / 2 = 60.
    expect(barAt({ left: 65, right: 295, top: 234, bottom: 238 }, bar, phone, null)).toEqual([60, 154])
  })

  test('on a tablet it stands beside the whole list of the storeys', () => {
    // A wall at the right edge, 100 px under the top of a plan whose list is 86 px wide and 190 px high, with 8 px around it.
    const right = { left: 900, right: 940, top: 200, bottom: 700 }
    // 200 − 26 − 54 = 120 is beside the list: it ends where the list starts, at 1000 − 94 − 300 = 606, instead of 692.
    expect(barAt(right, BAR, SIZE, null, [], 0, { width: 94, height: 198 })).toEqual([606, 120])
    // Further down it is over the wall again.
    expect(barAt({ ...right, top: 400 }, BAR, SIZE, null, [], 0, { width: 94, height: 198 })).toEqual([692, 320])
  })

  test('waits at the foot of the plan while a tool is in hand', () => {
    // (1000 − 300) / 2 = 350 and 800 − 54 − 8 = 738.
    expect(atFoot(BAR, SIZE)).toEqual([350, 738])
=======
  test('waits beside the plan while a tool is in hand, and never over the walls that the next touch may aim at', () => {
    // (1000 − 300) / 2 = 350 and 800 − 54 − 8 = 738, under walls that end at 728 = 800 − 72.
    expect(besideAll({ left: 300, top: 72, right: 700, bottom: 728 }, BAR, SIZE)).toEqual([350, 738])
    // Walls down to 790: the bar, 738 to 792, would cover the last one. It goes to the top, which is free down to 8 + 54 = 62.
    expect(besideAll({ left: 300, top: 100, right: 700, bottom: 790 }, BAR, SIZE)).toEqual([350, 8])
    // Closer, the building goes out of the screen on both sides: no bar at all.
    expect(besideAll({ left: -200, top: -100, right: 1200, bottom: 900 }, BAR, SIZE)).toBeNull()
    // A building that the bar stands beside leaves it where it is.
    expect(besideAll({ left: -200, top: -100, right: 340, bottom: 900 }, BAR, SIZE)).toEqual([350, 738])
>>>>>>> theirs
    // On a narrow plan it begins at the edge.
    expect(besideAll({ left: 0, top: 100, right: 310, bottom: 700 }, BAR, { width: 310, height: 800 })).toEqual([8, 738])
  })

  test('« Tout voir » leaves its place at the foot', () => {
    // 8 m by 14 m on 1000 × 800 px: (800 − 2 × 72) / 14 = 46.9 px per metre, so the lowest wall ends 72 px from the edge.
    const view = whole({ minX: 0, minY: 0, maxX: 8, maxY: 14 }, SIZE)
    const [[left, top], [right, bottom]] = [toScreen(view, [0, 14]), toScreen(view, [8, 0])]
    expect(besideAll({ left, top, right, bottom }, BAR, SIZE)).toEqual([350, 738])
  })
})

describe('the place of the selection', () => {
  test('a section line has one, and nothing has none', () => {
    const villa = sampleVilla()
    const [line] = Object.values(villa.sections)
    const box = boxAround(villa, [line!.id])!
    expect(box.minX).toBe(Math.min(line!.from[0], line!.to[0]))
    expect(box.maxY).toBe(Math.max(line!.from[1], line!.to[1]))
    expect(boxAround(villa, [])).toBeNull()
  })

  test('a door takes the room that its leaf sweeps', () => {
    const villa = sampleVilla()
    const door = Object.values(villa.elements).find((one) => one.type === 'opening' && one.leaf && !one.leaf.double)!
    const { minX, minY, maxX, maxY } = boxAround(villa, [door.id])!
    // As deep as it is wide, whatever the direction of its wall.
    expect(maxX - minX).toBeCloseTo(maxY - minY, 6)
  })
})

test('the figures of a stair with three sides are all readable', () => {
  // Two flights of 1.73 m, 1.30 m apart, at 80 px for one metre: their figures, 60 px wide, want the same place.
  const sides = [[[0, 0], [0, 1.73]], [[0, 1.73], [1.3, 1.73]], [[1.3, 0], [1.3, 1.73]]] as const
  const overlay = sides.flatMap(([from, to], i): Overlay[] => [
    { kind: 'measure', from, to, value: 1.73, field: `side-${i}` },
    { kind: 'handle', at: from, id: `point-${i}`, shape: 'point' },
  ])
  const entries = sides.map((_, i): Entry => ({ field: `side-${i}`, label: 'Côté', unit: 'm', value: 1.73 }))
  const pen = new Proxy({}, { get: (_, name) => (name === 'measureText' ? () => ({ width: 46 }) : () => {}), set: () => true }) as CanvasRenderingContext2D
  const figures = paintOverlay(pen, { overlay, entries }, { x: 300, y: 300, scale: 80 }, null, [])
  expect(figures.map(({ field }) => field)).toEqual(['side-0', 'side-1', 'side-2'])
  expect(figures.flatMap((a, i) => figures.slice(i + 1).filter((b) => overlap(a, b)))).toEqual([])
})
