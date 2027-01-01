import { expect, test } from 'vitest'
import type { Point } from '../src/core'
import { buildRoof } from '../src/roofs/build'
import { form } from './roofs-sample'
import { triangles } from './shapes-building'
import { cpuTime } from './cpu-time'

test('the roof of a house is made in a few milliseconds, with few triangles', () => {
  const points: Point[] = [[0, 0], [14, 0], [14, 6], [9, 6], [9, 13], [4, 13], [4, 6], [0, 6]]
  const dormer = { id: 'd', name: 'la lucarne', side: 0, position: 4, up: 1, width: 2, height: 1, walls: 0.15, front: null, sides: 30, overhang: 0.2 }
  const window = { id: 'w', name: 'la fenêtre de toit', side: 0, position: 8, up: 1, width: 0.8, length: 1.2 }
  const house = form(points, points.map(() => ({ slope: 45, overhang: 0.4 })), { layers: [0.05, 0.03, 0.2, 0.05, 0.02], dormers: [dormer], windows: [window] })
  const times = Array.from({ length: 60 }, () => {
    const start = cpuTime()
    const answer = buildRoof(house)
    const time = cpuTime() - start
    expect(answer.ok && [answer.made.left.length, answer.made.dormers.length, triangles(...answer.made.layers) < 500]).toEqual([0, 1, true])
    return time
  })
  // About 4 ms once warm on the machine where it was written. The fastest one counts, since a busy machine slows the others down.
  expect(Math.min(...times)).toBeLessThan(20)
})
