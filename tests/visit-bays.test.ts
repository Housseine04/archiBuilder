import { describe, expect, test } from 'vitest'
import type { Opening } from '../src/core'
import { createSolid } from '../src/view/solids'
import { createFloor } from '../src/view/walk'
import { given } from './core-sample'
import { at, box, element, opening, path, shapesOf, wall } from './shapes-building'

/** Two floors of 4,00 m by 3,00 m at +3,00, on both sides of a wall of 0,20 m along y = 0, and someone who walks north from 1,50 m south of it. */
async function walked(kind: Opening['kind'], [position, width, sill, height]: [number, number, number, number], own: Record<string, unknown> = {}, hasTerrace = true): Promise<number> {
  const shapes = await shapesOf(
    element('slab', 'room', { outline: box(0, -3, 4, 0), holes: [], assembly: 'deck', top: at('above') }),
    ...(hasTerrace ? [element('slab', 'terrace', { outline: box(0, 0, 4, 3), holes: [], assembly: 'deck', top: at('above', -0.05) })] : []),
    wall('wall', path([0, 0], [4, 0]), { external: true, base: at('above'), top: at('above', 2.8) }), opening('bay', 'wall', kind, [position, width, sill, height], own),
  )
  const solids = [...shapes.values()].map(createSolid)
  const floor = createFloor(() => solids)
  let spot = [1.6, -1.5, 3] as [number, number, number]
  for (let i = 0; i < 60; i++) spot = [...floor.walk(spot, 0, 0.05)] as typeof spot
  return spot[1]
}

describe('a bay, in the visit', () => {
  test('leads to the terrace behind it, whatever its panels are', async () => {
    for (const own of [{}, { panels: 2 }, { mullions: [given(0.6), given(1.8)], transoms: [given(2)] }]) {
      // 60 steps of 5 cm from −1,50.
      expect(await walked('glazed', [0.8, 2.4, 0, 2.2], own)).toBeCloseTo(1.5, 1)
    }
  })

  test('stops who would fall on the other side', async () => {
    // The floor ends at 0,00 and the frame, on which one can stand, before the outside face of the wall, at 0,10.
    expect(await walked('glazed', [0.8, 2.4, 0, 2.2], {}, false)).toBeLessThan(0.1)
  })

  test('over a parapet, or a window, is not a way', async () => {
    // The wall begins at −0,10, and the shoulders take 0,20 m.
    expect(await walked('glazed', [0.8, 2.4, 0.9, 1.3])).toBeCloseTo(-0.3, 2)
    expect(await walked('window', [0.8, 2.4, 0, 2.2])).toBeLessThan(-0.15)
  })
})
