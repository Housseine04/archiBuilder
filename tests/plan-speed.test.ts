import { expect, test } from 'vitest'
import type { Element, Point } from '../src/core/types'
import { storeyPlan } from '../src/plan'
import { assembly, known, layer, opening, room, storey, straight, wall } from './plan-building'
import { cpuTime } from './cpu-time'

test('a storey of 60 walls is worked out in a few milliseconds', () => {
  const facade = assembly(
    'facade', layer('finish', 0.02), layer('structure', 0.14), layer('insulation', 0.1), layer('cavity', 0.04), layer('finish', 0.1),
  )
  const partition = assembly('partition', layer('finish', 0.015), layer('structure', 0.1), layer('finish', 0.015))
  // A slightly irregular grid of 6 × 4 rooms, each side of each room being one wall.
  const at = (i: number, j: number): Point => [i * 3 + (j % 2) * 0.1, j * 3.2 + (i % 3) * 0.12]
  const elements: Element[] = []
  const add = (from: Point, to: Point, outside: boolean) => {
    const id = `w${elements.length}`
    elements.push(wall(id, straight(from, to), outside ? 'facade' : 'partition', outside ? 'right' : 'centre'))
  }
  for (let j = 0; j <= 4; j++) {
    for (let i = 0; i < 6; i++) {
      if (j === 4) add(at(i + 1, j), at(i, j), true)
      else add(at(i, j), at(i + 1, j), j === 0)
    }
  }
  for (let i = 0; i <= 6; i++) {
    for (let j = 0; j < 4; j++) {
      if (i === 0) add(at(i, j + 1), at(i, j), true)
      else add(at(i, j), at(i, j + 1), i === 6)
    }
  }
  add(at(0, 0), [-3, 0], true)
  add(at(6, 0), [21, 0], true)
  expect(elements).toHaveLength(60)
  for (let i = 0; i < 40; i++) elements.push(opening(`o${i}`, `w${i}`, known(0.8), known(0.9)))
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) elements.push(room(`r${i}${j}`, [i * 3 + 1.5, j * 3.2 + 1.6]))
  const project = storey([facade, partition], elements)

  const times = Array.from({ length: 60 }, () => {
    const start = cpuTime()
    const plan = storeyPlan(project, 'ground')
    const time = cpuTime() - start
    expect(plan.rooms.every(({ area }) => area !== null && area > 6)).toBe(true)
    return time
  })
  // About 5 ms once warm on the machine where it was written. The limit is wide, so that a busy machine passes.
  const median = times.slice(20).sort((a, b) => a - b)[20]!
  expect(median).toBeLessThan(50)
})
