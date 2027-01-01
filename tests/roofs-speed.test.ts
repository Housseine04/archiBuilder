import { expect, test } from 'vitest'
import type { Point } from '../src/core'
import { buildRoof } from '../src/roofs/build'
import { form } from './roofs-sample'
import { triangles } from './shapes-building'
import { cpuTime } from './cpu-time'

const points: Point[] = [[0, 0], [14, 0], [14, 6], [9, 6], [9, 13], [4, 13], [4, 6], [0, 6]]
const dormer = { id: 'd', name: 'la lucarne', side: 0, position: 2, up: 1.5, width: 1.5, height: 0.9, walls: 0.1, front: null, sides: 30, overhang: 0.1 }
const window = { id: 'w', name: 'la fenêtre de toit', side: 0, position: 6.5, up: 1, width: 0.8, length: 1.2 }

test('the roof of a house with two slopes, five layers, dormers and windows is made in a few milliseconds, with few triangles', { timeout: 30_000 }, () => {
  const house = form(points, points.map((_, i) => ({ slope: i % 2 === 0 ? 40 : 50, overhang: 0.4 })), {
    layers: [0.05, 0.03, 0.2, 0.05, 0.02], dormers: [dormer, { ...dormer, id: 'e', position: 9 }], windows: [window, { ...window, id: 'v', position: 7.6 }],
  })
  const times = Array.from({ length: 300 }, () => {
    const start = cpuTime()
    buildRoof(house)
    return cpuTime() - start
  })
  const answer = buildRoof(house)
  expect(answer.ok && [answer.made.left.length, answer.made.windows.length, answer.made.dormers.length]).toEqual([0, 2, 2])
  expect(answer.ok && triangles(...answer.made.layers)).toBeLessThan(1200)
  // About 5 ms once warm on the machine where it was written. The fastest one counts, since a busy machine slows the others down.
  expect(Math.min(...times)).toBeLessThan(9)
})
