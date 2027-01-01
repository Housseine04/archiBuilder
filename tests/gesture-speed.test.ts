import { expect, test } from 'vitest'
import { belowOf, pictureOf } from '../src/app/draft/picture'
import { analyse, type Point, type Wall } from '../src/project'
import { site } from './edit-hand'
import { villas } from './villas'

/** The first times, a program is still being prepared. */
const FIRST = 8
const TIMES = 20

test('once the hand lets go of a wall of a large building, the page is held for less than 30 ms', { timeout: 120_000 }, () => {
  const hand = site([], villas(3))
  const { board, session } = hand
  const wall = hand.all('wall').find(({ storey, external, id }) => storey === 'ground' && !external && id.endsWith('-copy1'))!
  board.setStorey('ground')
  board.select([wall.id])

  const times: number[] = []
  for (let i = 0; i < FIRST + TIMES; i++) {
    const [[ax, ay], [bx, by]] = hand.element<Wall>(wall.id).path.points as [Point, Point]
    const [middle, length] = [[(ax + bx) / 2, (ay + by) / 2] as const, Math.hypot(bx - ax, by - ay)]
    const aside = ([x, y]: readonly [number, number], far: number): Point => [x - ((by - ay) / length) * far, y + ((bx - ax) / length) * far]
    const step = i % 2 ? 0.1 : -0.1
    hand.press(aside(middle, 0))
    hand.move(aside(middle, step / 2))
    hand.move(aside(middle, step))
    const before = session.project
    const [start, used] = [performance.now(), process.cpuUsage()]
    hand.release(aside(middle, step))
    const { project } = session
    const { rooms } = analyse(project)
    pictureOf(project, 'ground', rooms)
    belowOf(project, 'ground')
    const { user, system } = process.cpuUsage(used)
    times.push(Math.min(performance.now() - start, (user + system) / 1000))
    if (project === before) throw new Error(JSON.stringify([i, wall.id, wall.path, hand.hint(), board.state().selected]))
  }
  // The quickest of them, because this machine may be busy with something else.
  const least = Math.min(...times.slice(FIRST))
  if (process.env.GESTURE_SPEED) process.stdout.write(`least ${least.toFixed(1)} ms, all ${times.map((time) => time.toFixed(0)).join(' ')}\n`)
  expect(least).toBeLessThan(30)
})
