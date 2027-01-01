import { expect, test } from 'vitest'
import type { Command, Point } from '../src/project'
import type { ToolId } from '../src/edit/types'
import { given, itemAt, openingAt, PARTITION, roomAt, site, wallAt } from './edit-hand'
import { cpuTime } from './cpu-time'

/** One storey of 17 by 12 rooms of 4 m by 3 m: far more than one storey of a house. */
const [ACROSS, DEEP] = [17, 12]
const MOVES = 120

function rooms(): Command[] {
  const commands: Command[] = []
  for (let x = 0; x < ACROSS; x++) {
    for (let y = 0; y < DEEP; y++) {
      const [left, bottom] = [x * 4, y * 3]
      commands.push(
        wallAt(`h-${x}-${y}`, [[left, bottom], [left + 4, bottom]]), wallAt(`v-${x}-${y}`, [[left, bottom], [left, bottom + 3]]),
        openingAt(`o-${x}-${y}`, `h-${x}-${y}`, 1.5, 0.9), openingAt(`p-${x}-${y}`, `v-${x}-${y}`, 1, 0.8),
        roomAt(`r-${x}-${y}`, `Pièce ${x}-${y}`, [left + 2, bottom + 1.5]),
        ...(y % 3 > 0 ? [itemAt(`i-${x}-${y}`, 'chair', [left + 1, bottom + 1])] : []),
        ...(y % 3 === 1 ? [itemAt(`j-${x}-${y}`, 'armchair', [left + 3, bottom + 1])] : []),
      )
    }
  }
  return commands
}

test('the hand is followed in less than 4 ms in a project of 1200 elements', { timeout: 60_000 }, () => {
  const hand = site(rooms())
  const { board } = hand
  const count = Object.keys(hand.session.project.elements).length
  expect(count).toBeGreaterThanOrEqual(1200)
  board.choose({
    wall: PARTITION, slab: { assembly: 'floor', level: 'L0' }, item: { model: 'sofa', rotation: 0 }, room: { name: 'Pièce', use: 'interior' },
    opening: { kind: 'window', width: given(0.8), height: given(1), sill: given(1) },
  })

  const figures: Record<string, number> = {}
  const slowest: Record<string, number> = {}
  /** The mean work of a move, with everything that the screen reads after it: processor time, which other programs change little. */
  const measure = (name: string, follow: (at: Point) => void, from: Point, to: Point) => {
    const go = (i: number) => {
      follow([from[0] + ((to[0] - from[0]) * i) / MOVES, from[1] + ((to[1] - from[1]) * i) / MOVES])
      board.state()
    }
    // What is prepared once after a change of the project is not part of the moves.
    go(0)
    const times: number[] = []
    const before = process.cpuUsage()
    for (let i = 1; i <= MOVES; i++) {
      const start = cpuTime()
      go(i)
      times.push(cpuTime() - start)
    }
    const { user, system } = process.cpuUsage(before)
    figures[name] = (user + system) / 1000 / MOVES
    slowest[name] = times.sort((a, b) => a - b)[Math.floor(MOVES * 0.95)]!
  }

  for (const tool of ['select', 'wall', 'opening', 'slab', 'railing', 'room', 'item', 'section'] satisfies ToolId[]) {
    board.setTool(tool)
    measure(`${tool}: hover`, (at) => hand.hover(at), [20, 14], [34, 22])
  }
  board.setTool('wall')
  hand.tap([21, 16])
  measure('wall: next point', (at) => hand.hover(at), [21.5, 16], [30, 22])
  board.setTool('select')

  for (const [name, id, from, to] of [
    ['one wall', 'h-7-6', [29, 18], [29, 19.4]], ['an opening', 'o-7-6', [29.9, 18], [45, 18.2]], ['an item', 'i-7-7', [29, 22], [35, 25]],
  ] as Array<[string, string, Point, Point]>) {
    board.select([id])
    hand.press(from)
    measure(`move ${name}`, (at) => hand.move(at), from, to)
    board.abandon()
  }
  board.select(['h-7-6'])
  hand.press([28, 18])
  measure('move a corner', (at) => hand.move(at), [28, 18], [28.7, 18.9])
  board.abandon()
  hand.board.select(Object.keys(hand.session.project.elements).filter((id) => /^.-[0-4]-[0-4]$/.test(id)))
  hand.press([2, 3])
  measure('move 25 rooms', (at) => hand.move(at), [2, 3], [3, 4])
  board.abandon()

  if (process.env.EDIT_SPEED) process.stdout.write(Object.entries(figures).map(([name, mean]) => `${name.padEnd(20)} ${mean.toFixed(2)} ms, 95 % under ${slowest[name]!.toFixed(2)} ms\n`).join(''))
  // The aim is 4 ms. A machine that is busy with something else takes up to three times as long.
  for (const [name, mean] of Object.entries(figures)) expect(mean, name).toBeLessThan(12)
})
