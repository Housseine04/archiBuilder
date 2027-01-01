import { describe, expect, test } from 'vitest'
import type { Point } from '../src/project'
import { analyse } from '../src/project'
import { BOX, FACADE, PARTITION, site, wallAt } from './edit-hand'

const near = (point: Point, [x, y]: Point) => {
  expect(point[0]).toBeCloseTo(x, 4)
  expect(point[1]).toBeCloseTo(y, 4)
}

describe('a house drawn by touches only', () => {
  /** Two rooms and a loggia set back in the south façade. The figures are the inside faces. */
  function house() {
    const hand = site()
    const { board, tap } = hand
    board.setTool('wall')
    board.choose({ wall: FACADE })
    // 9 m by 5 m inside, less a loggia of 3 m by 2 m at the south-east corner.
    tap([0, 0], [6, 0], [6, 2], [9, 2], [9, 5], [0, 5], [0, 0])
    board.choose({ wall: PARTITION })
    tap([4, 0], [4, 5], [4, 5])
    board.setTool('slab')
    board.choose({ slab: { assembly: 'floor', level: 'L0' } })
    // The floor of the loggia: between the two façades, 3 m by 2 m.
    hand.drag([6, 2], [9, 0])
    board.setTool('railing')
    board.choose({ railing: { height: { status: 'unknown' }, style: 'glass' } })
    tap([6, 0], [9, 0], [9, 2], [9, 2])
    board.setTool('room')
    for (const [name, at, use] of [['Séjour', [2, 2], 'interior'], ['Chambre', [5, 3], 'interior'], ['Loggia', [7.5, 1], 'terrace']] as const) {
      board.choose({ room: { name, use } })
      tap(at)
    }
    return hand
  }

  test('has the walls, the joints and the areas that were drawn', () => {
    const hand = house()
    expect(hand.all('wall')).toHaveLength(7)
    // Séjour: from the inside face at x = 0 to the partition at 4 − 0.05: 3.95 × 5 = 19.75 m².
    // Chambre: from 4.05 to 9, 5 m deep, less the loggia with its two walls of 0.30 m, whose line is the inside face:
    // 4.95 × 5 − 3 × 2 = 18.75 m².
    // Loggia: 3 m by 2 m, less the walls of 0.30 m on two sides: 2.70 × 1.70 = 4.59 m².
    expect(hand.areas()).toEqual({ Séjour: 19.75, Chambre: 18.75, Loggia: 4.59 })
    expect(analyse(hand.session.project).warnings).toEqual([])
  })

  test('comes back step by step to an empty plan, and forward to the same house', () => {
    const hand = house()
    const whole = JSON.stringify(hand.session.project)
    // 6 façades, 1 partition, 1 floor, 1 railing and 3 rooms.
    expect(hand.steps()).toHaveLength(12)
    for (let i = 0; i < 12; i++) hand.undo()
    expect(hand.session.project.elements).toEqual({})
    for (let i = 0; i < 12; i++) hand.redo()
    expect(JSON.stringify(hand.session.project)).toBe(whole)
  })
})

describe('a loop of façades', () => {
  const corners: Point[] = [[0, 0], [5, 0], [5, 3], [0, 3]]

  test.each([['with the inside on its left', corners], ['the other way', corners.toReversed()]])('drawn %s has its layers from inside to outside', (_, points) => {
    const hand = site()
    hand.board.setTool('wall')
    hand.board.choose({ wall: FACADE })
    hand.tap(...points, points[0]!)
    expect(hand.board.state().isDrawing).toBe(false)
    hand.board.setTool('room')
    hand.board.choose({ room: { name: 'Pièce', use: 'interior' } })
    hand.tap([2, 1])
    // The line is the inside face whichever way it was drawn: 5 × 3 = 15 m².
    expect(hand.areas()).toEqual({ Pièce: 15 })
    // Every wall runs with the inside on its left, so that its first layer is the inside one.
    for (const [from, to] of hand.walls() as Array<[Point, Point]>) {
      const centre: Point = [2.5 - from[0], 1.5 - from[1]]
      expect((to[0] - from[0]) * centre[1] - (to[1] - from[1]) * centre[0]).toBeGreaterThan(0)
    }
  })

  const slanted: Point[] = [[0, 0], [4, 0], [5, 3], [1, 3]]

  test.each([['one way', slanted], ['the other way', slanted.toReversed()]])('with slanted walls drawn %s has the area of a parallelogram', (_, points) => {
    const hand = site()
    hand.board.setTool('wall')
    hand.board.choose({ wall: FACADE })
    for (const at of points) {
      hand.press(at, { isFree: true })
      hand.release(at, { isFree: true })
    }
    hand.tap(points[0]!)
    hand.board.setTool('room')
    hand.board.choose({ room: { name: 'Pièce', use: 'interior' } })
    hand.tap([2.5, 1.5])
    // A base of 4 m and a height of 3 m: 4 × 3 = 12 m².
    expect(hand.areas()).toEqual({ Pièce: 12 })
    expect(analyse(hand.session.project).warnings).toEqual([])
  })

  test('starts anywhere near its first point to close', () => {
    const hand = site()
    hand.board.setTool('wall')
    hand.board.choose({ wall: PARTITION })
    hand.tap([0, 0], [4, 0], [4, 3], [0.03, -0.02])
    expect(hand.walls()).toEqual([[[0, 0], [4, 0]], [[4, 0], [4, 3]], [[4, 3], [0, 0]]])
  })
})

describe('what holds the hand', () => {
  /** A wall from the middle of a room to where the hand is held. */
  const held = (from: Point, hand: Point, own = {}) => {
    const one = site(BOX)
    one.board.setTool('wall')
    one.board.choose({ wall: PARTITION })
    one.tap(from)
    one.hover(hand, own)
    const snap = one.board.state().overlay.find((mark) => mark.kind === 'snap')
    return snap ? { to: snap.to, at: snap.at } : null
  }

  test('ends first, then the middle of a wall, a wall, a corner in line, and angles', () => {
    expect(held([3, 2], [5.97, 3.97])).toEqual({ to: 'end', at: [6, 4] })
    // The guide square to the wall goes through the start: x = 2.
    expect(held([2, 2], [2.03, 3.98])).toEqual({ to: 'crossing', at: [2, 4] })
    expect(held([1, 1], [3.02, 4.01])).toEqual({ to: 'middle', at: [3, 4] })
    expect(held([1, 1], [4.512, 4.01])).toEqual({ to: 'wall', at: [4.51, 4] })
    // Above the house, in line with the east wall and level with the start.
    expect(held([3, 6], [6.02, 6.01])).toEqual({ to: 'alignment', at: [6, 6] })
    expect(held([1, 1], [2.004, 2.01])).toMatchObject({ to: 'angle' })
  })

  test('lengths keep to 5 cm seen from afar, and to 1 cm from near', () => {
    expect(held([1, 2], [2.237, 2.01])!.at).toEqual([2.24, 2])
    expect(held([1, 2], [2.237, 2.01], { reach: 0.2 })!.at).toEqual([2.25, 2])
  })

  test('with the key that keeps straight, a line stays along the building however far the hand is', () => {
    expect(held([1, 1], [4.2, 2.4], { isStraight: true })!.at).toEqual([4.2, 1])
  })

  test('the magnet off takes the exact place', () => {
    const one = site(BOX)
    one.board.setTool('wall')
    one.board.choose({ wall: PARTITION })
    one.tap([1, 1])
    one.press([5.987, 3.9814], { isFree: true })
    one.release([5.987, 3.9814], { isFree: true })
    expect(one.walls()[4]).toEqual([[1, 1], [5.987, 3.981]])
  })
})

test('the walls of a storey stand on those of the storey below', () => {
  // A slanted façade whose ends are at no whole step: 5 m at 45 degrees goes 3.5355 m along both axes.
  const hand = site([wallAt('below', [[0, 0], [3.5355, 3.5355]], FACADE)])
  hand.board.setStorey('first')
  hand.board.setTool('wall')
  hand.board.choose({ wall: FACADE })
  hand.tap([0.03, 0.01], [3.52, 3.56])
  expect(hand.walls()[1]).toEqual([[0, 0], [3.5355, 3.5355]])
})

describe('one wall after the other', () => {
  const start = (...more: Parameters<typeof site>) => {
    const hand = site(...more)
    hand.board.setTool('wall')
    hand.board.choose({ wall: PARTITION })
    return hand
  }

  test('a stroke draws one wall, and the next one goes on from its end', () => {
    const hand = start()
    hand.drag([1, 1], [4, 1.02])
    expect(hand.walls()).toEqual([[[1, 1], [4, 1]]])
    hand.tap([4.01, 3])
    expect(hand.walls()[1]).toEqual([[4, 1], [4, 3]])
    expect(hand.steps()).toEqual(['Tracer un mur', 'Tracer un mur'])
  })

  test('a slanted wall keeps to 15 degrees, and is free with the magnet off', () => {
    const hand = start()
    // 30 degrees: 4 m along give 4 × tan 30 = 2.309 m. The hand is 2 cm aside.
    hand.tap([0, 0], [4, 2.33], [4, 2.33])
    const [[, to]] = hand.walls() as [[Point, Point]]
    expect(Math.atan2(to[1], to[0]) * 180 / Math.PI).toBeCloseTo(30, 3)
    const free = start()
    free.press([0, 0], { isFree: true })
    free.release([0, 0], { isFree: true })
    free.press([4, 2.3333], { isFree: true })
    free.release([4, 2.3333], { isFree: true })
    near(free.walls()[0]![1]!, [4, 2.333])
  })

  test('a typed length wins over the hand and keeps its direction', () => {
    const hand = start()
    hand.tap([0, 0])
    hand.hover([2.9, 0.01])
    expect(hand.figure('length')).toBeCloseTo(2.9, 6)
    expect(hand.board.type('length', 3.415)).toBeNull()
    expect(hand.walls()).toEqual([[[0, 0], [3.415, 0]]])
    // The chain goes on from there, and the length of a wall that is already drawn can still be typed.
    hand.tap([3.415, 2])
    expect(hand.board.type('length', 1.75)).toBeNull()
    expect(hand.walls()[1]).toEqual([[3.415, 0], [3.415, 1.75]])
    expect(hand.board.type('length', 0.02)).toBe('Un mur fait au moins 10 cm.')
    expect(hand.steps()).toEqual(['Tracer un mur', 'Tracer un mur', 'Longueur du mur'])
  })

  test('a typed angle holds until the next point', () => {
    const hand = start()
    hand.tap([0, 0])
    hand.hover([2, 0.5])
    hand.board.type('angle', 40)
    hand.hover([3, 1])
    hand.board.type('length', 2)
    // 2 m at 40 degrees: 2 × cos 40 = 1.5321 m, 2 × sin 40 = 1.2856 m.
    near(hand.walls()[0]![1]!, [1.5321, 1.2856])
  })

  test('a wall ends on the line of another one, and the other one stays whole', () => {
    const hand = start(BOX)
    hand.tap([2.5, 0.02], [2.52, 3.97], [2.52, 3.97])
    expect(hand.walls()).toHaveLength(5)
    expect(hand.walls()[4]).toEqual([[2.5, 0], [2.5, 4]])
    expect(hand.wall('south').path.points).toEqual([[0, 0], [6, 0]])
  })

  test('a wall that crosses others is cut, and each part stops against them', () => {
    const hand = start([...BOX, wallAt('middle', [[3, 0], [3, 4]])])
    // From west to east through the partition in the middle.
    hand.tap([0, 2], [6, 2], [6, 2])
    expect(hand.walls().slice(5)).toEqual([[[0, 2], [3, 2]], [[3, 2], [6, 2]]])
    expect(hand.steps()).toEqual(['Tracer un mur'])
    expect(analyse(hand.session.project).warnings).toEqual([])
  })

  test('what is too short, or already there, is refused with the reason', () => {
    const hand = start(BOX)
    hand.tap([1, 2])
    hand.press([1.07, 2], { reach: 0.02 })
    hand.release([1.07, 2], { reach: 0.02 })
    expect(hand.hint()).toEqual({ text: 'Un mur fait au moins 10 cm.', isRefusal: true })
    hand.board.finish()
    hand.tap([0, 0], [6, 0])
    expect(hand.hint()).toEqual({ text: 'Un mur est déjà à cet endroit.', isRefusal: true })
    expect(hand.steps()).toEqual([])
  })

  test('undo in the middle of a chain takes the last wall, and the chain goes on from there', () => {
    const hand = start()
    hand.tap([0, 0], [4, 0], [4, 3])
    hand.undo()
    expect(hand.board.state().isDrawing).toBe(true)
    hand.tap([4, 2])
    expect(hand.walls()).toEqual([[[0, 0], [4, 0]], [[4, 0], [4, 2]]])
    // Escape takes back a point, and the last one leaves the tool.
    hand.board.back()
    hand.board.back()
    hand.board.back()
    expect(hand.walls()).toEqual([])
    expect(hand.board.state()).toMatchObject({ isDrawing: false, tool: 'wall' })
    hand.board.back()
    expect(hand.board.state().tool).toBe('select')
  })

  test('without a composition nothing is drawn, and the board says what it needs', () => {
    const hand = site()
    hand.board.setTool('wall')
    hand.tap([0, 0], [4, 0])
    expect(hand.hint()).toEqual({ text: "Choisissez d'abord la composition du mur.", isRefusal: true })
    expect(hand.walls()).toEqual([])
  })

  test('a pointer that is taken away leaves nothing', () => {
    const hand = start()
    hand.press([0, 0])
    hand.move([3, 0])
    hand.board.abandon()
    expect(hand.board.state()).toMatchObject({ isDrawing: false, overlay: [] })
    expect(hand.walls()).toEqual([])
  })
})
