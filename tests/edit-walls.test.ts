import { describe, expect, test } from 'vitest'
import type { Point } from '../src/project'
import { analyse } from '../src/project'
import { sceneOf } from '../src/edit/scene'
import { BOX, FACADE, PARTITION, roomAt, site, wallAt, type Site } from './edit-hand'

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

  // The line follows the left face. Drawn with the inside on its left it is the inside face: 5 × 3 = 15 m².
  // The other way it is the outside face, two walls of 0.30 m less both ways: 4.40 × 2.40 = 10.56 m².
  test.each([['with the inside on its left', corners, 15], ['the other way', corners.toReversed(), 10.56]])('drawn %s has its layers from inside to outside', (_, points, area) => {
    const hand = site()
    hand.board.setTool('wall')
    hand.board.choose({ wall: FACADE })
    hand.tap(...points, points[0]!)
    expect(hand.board.state().isDrawing).toBe(false)
    hand.board.setTool('room')
    hand.board.choose({ room: { name: 'Pièce', use: 'interior' } })
    hand.tap([2, 1])
    expect(hand.areas()).toEqual({ Pièce: area })
    // Every wall runs with the inside on its left, so that its first layer is the inside one.
    for (const [from, to] of hand.walls() as Array<[Point, Point]>) {
      const centre: Point = [2.5 - from[0], 1.5 - from[1]]
      expect((to[0] - from[0]) * centre[1] - (to[1] - from[1]) * centre[0]).toBeGreaterThan(0)
    }
  })

  const slanted: Point[] = [[0, 0], [4, 0], [5, 3], [1, 3]]

  // A base of 4 m and a height of 3 m: 4 × 3 = 12 m². The other way the walls stand inside the line: the height loses
  // 2 × 0.30 m and the base 2 × 0.30 / sin 71.565° = 0.6325 m: 3.3675 × 2.40 = 8.0821 m².
  test.each([['one way', slanted, 12], ['the other way', slanted.toReversed(), 8.0821]])('with slanted walls drawn %s has the area of a parallelogram', (_, points, area) => {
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
    expect(hand.areas()).toEqual({ Pièce: area })
    expect(analyse(hand.session.project).warnings).toEqual([])
  })

  /** From west to east and from south to north, the outside of the walls drawn first. */
  const extent = (hand: Site, count: number) => {
    const points = hand.all('wall').slice(0, count).flatMap(({ id }) => sceneOf(hand.session.project, 'ground').outlines().get(id)!.outer)
    return [0, 1].map((axis) => [Math.min, Math.max].map((end) => Math.round(end(...points.map((point) => point[axis]!)) * 1e4) / 1e4))
  }

  // 12 m by 11 m along the line. Clockwise, the walls of 0.30 m lie inside a line on their left face, and outside one on their right face.
  test.each([
    ['left', [-0.3, 0], [[0, 12], [-11, 0]]],
    ['right', [0, 0.3], [[-0.3, 12.3], [-11.3, 0.3]]],
  ] as const)('typed clockwise along the %s face, keeps every wall on its side of the line', (line, first, whole) => {
    const hand = site()
    hand.board.setTool('wall')
    hand.board.choose({ wall: { ...FACADE!, line } })
    let at: Point = [0, 0]
    hand.tap(at)
    for (const [dx, dy, length] of [[1, 0, 12], [0, -1, 6], [-1, 0, 5], [0, -1, 5], [-1, 0, 7]] as const) {
      hand.hover([at[0] + dx * 2, at[1] + dy * 2])
      expect(hand.board.type('length', length)).toBeNull()
      at = [at[0] + dx * length, at[1] + dy * length]
      // The first wall does not jump once the next ones tell where the inside is.
      expect(extent(hand, 1)[1]).toEqual(first)
    }
    hand.tap([0, 0])
    expect(hand.walls()).toHaveLength(6)
    expect(extent(hand, 6)).toEqual(whole)
  })

  test('a wall drawn along its face is turned round without moving', () => {
    // 6 m by 4.50 m between four walls whose line is the inside face: 27 m².
    const hand = site([
      wallAt('south', [[0, 0], [6, 0]], FACADE), wallAt('east', [[6, 0], [6, 4.5]], FACADE),
      wallAt('north', [[6, 4.5], [0, 4.5]], FACADE), wallAt('west', [[0, 4.5], [0, 0]], FACADE),
      roomAt('living', 'Séjour', [3, 2]),
    ])
    expect(hand.areas()).toEqual({ Séjour: 27 })
    hand.board.select(['north'])
    expect(hand.board.flip('side')).toBeNull()
    expect(hand.areas()).toEqual({ Séjour: 27 })
    expect(hand.wall('north')).toMatchObject({ line: 'right', path: { points: [[0, 4.5], [6, 4.5]] } })
  })

  test('starts anywhere near its first point to close', () => {
    const hand = site()
    hand.board.setTool('wall')
    hand.board.choose({ wall: PARTITION })
    hand.tap([0, 0], [4, 0], [4, 3], [0.03, -0.02])
    expect(hand.walls()).toEqual([[[0, 0], [4, 0]], [[4, 0], [4, 3]], [[4, 3], [0, 0]]])
  })
})

describe('a measured outline that misses its start', () => {
  /** Walls of 0.30 m measured clockwise along their inside face. They come back 4 cm to the right of the start and 3 cm above it. */
  const measured = () => {
    const hand = site()
    hand.board.setTool('wall')
    hand.board.choose({ wall: { ...FACADE!, external: false, line: 'right' } })
    let at: Point = [0, 0]
    hand.tap(at)
    for (const [dx, dy, length] of [[1, 0, 5.42], [0, -1, 3.87], [-1, 0, 5.38], [0, 1, 3.9]] as const) {
      hand.hover([at[0] + dx * 2, at[1] + dy * 2])
      hand.board.type('length', length)
      at = [at[0] + dx * length, at[1] + dy * length]
    }
    return hand
  }
  const TEXT = "2 murs de l'étage « RDC » ne se rejoignent pas exactement à leur angle : l'écart est de 4 cm et 3 cm."

  test('says by how much and where, when the line ends and as long as it is so', () => {
    const hand = measured()
    hand.board.finish()
    expect(hand.hint()).toEqual({ text: "Le tracé ne se ferme pas exactement : l'écart est de 4 cm et 3 cm.", isRefusal: true })
    expect(hand.board.state().overlay).toEqual([{ kind: 'fault', at: [0, 0] }])
    const { warnings } = analyse(hand.session.project)
    const [first, last] = [hand.all('wall')[0]!.id, hand.all('wall')[3]!.id]
    expect(warnings.map(({ text, concerns }) => [text, [...concerns].sort()])).toEqual([[TEXT, [first, last].sort()]])
    // The next gesture puts the mark away, and the corner stays to be looked at.
    hand.tap([10, 10])
    expect(hand.board.state().overlay.some(({ kind }) => kind === 'fault')).toBe(false)
  })

  test('shows each side with the length that the plan draws', () => {
    const hand = measured()
    hand.board.finish()
    hand.board.setTool('room')
    hand.board.choose({ room: { name: 'Séjour', use: 'interior' } })
    hand.tap([2, -2])
    // The inside face of the first wall runs from the last one, 4 cm further, to the second one: 5.42 − 0.04 = 5.38 m.
    expect(hand.areas()).toEqual({ Séjour: Math.round(5.38 * 3.87 * 1e4) / 1e4 })
    const [first] = hand.all('wall')
    hand.board.setTool('select')
    hand.board.select([first!.id])
    expect(hand.figure('length')).toBeCloseTo(5.38, 9)
    expect(hand.measures()).toContain(5.38)
    // What is typed is what one sees.
    hand.board.type('length', 5.4)
    expect(hand.figure('length')).toBeCloseTo(5.4, 9)
    expect(hand.areas()).toEqual({ Séjour: Math.round(5.4 * 3.87 * 1e4) / 1e4 })
  })

  test('with a gap between two walls, shows the place that stays open', () => {
    const hand = site([wallAt('south', [[0, 0], [4, 0]]), wallAt('east', [[4, 0], [4, 3]]), wallAt('north', [[4, 3], [0, 3]]), wallAt('west', [[0, 3], [0, 0.1]])])
    // The west wall stops 0.10 m from the middle of the south one, which is 0.05 m from its face.
    expect(analyse(hand.session.project).warnings.map(({ text }) => text)).toEqual(["2 murs de l'étage « RDC » ne se touchent pas : il reste 5 cm entre eux."])
    hand.board.setTool('room')
    hand.board.choose({ room: { name: 'Séjour', use: 'interior' } })
    hand.tap([2, 1])
    expect(hand.hint()).toEqual({ text: "Cet endroit n'est pas fermé par des murs. Les murs qui ne touchent rien sont entourés.", isRefusal: true })
    expect(hand.board.state().overlay).toContainEqual({ kind: 'fault', at: [0, 0.1] })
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

describe('against the outer face of a wall that is there', () => {
  /** A partition 0.10 m thick whose line is its inside face, for an annex to the east of a house whose east face is at 6 + 0.30 m. */
  const annex = () => {
    const hand = site([...BOX, roomAt('living', 'Séjour', [3, 2])])
    hand.board.setTool('wall')
    hand.board.choose({ wall: { ...PARTITION!, line: 'left' } })
    hand.tap([6.33, 0.503])
    for (const [to, length] of [[[8, 0.5], 3.12], [[9.42, 2], 3], [[8, 3.5], 3.12]] as Array<[Point, number]>) {
      hand.hover(to)
      expect(hand.board.type('length', length)).toBeNull()
    }
    hand.board.finish()
    hand.board.setTool('room')
    hand.board.choose({ room: { name: 'Annexe', use: 'interior' } })
    hand.tap([8, 2])
    return hand
  }

  test('a new wall starts there, and its length is counted from there', () => {
    const hand = annex()
    expect(hand.walls().slice(4)).toEqual([[[6.3, 0.5], [9.42, 0.5]], [[9.42, 0.5], [9.42, 3.5]], [[9.42, 3.5], [6.3, 3.5]]])
    // Between the face of the house and the faces of the annex: 3.12 × 3 = 9.36 m².
    expect(hand.areas()).toEqual({ Séjour: 24, Annexe: 9.36 })
    expect(analyse(hand.session.project).warnings).toEqual([])
  })

  test('the walls that stop there follow it', () => {
    const hand = annex()
    hand.board.setTool('select')
    hand.board.select(['east'])
    hand.drag([6.15, 2], [6.65, 2])
    // The house is 0.50 m wider and the annex 0.50 m narrower: 6.50 × 4 = 26 m² and 2.62 × 3 = 7.86 m².
    expect(hand.areas()).toEqual({ Séjour: 26, Annexe: 7.86 })
    hand.undo()
    // The corner of the house goes 0.63 m to the east: 4 m high, the wall leans by 0.1575 m for each metre.
    hand.board.select(['north'])
    hand.drag([6, 4], [6.63, 4], { isFree: true })
    for (const [start, y] of [[hand.walls()[4]![0]!, 0.5], [hand.walls()[6]![1]!, 3.5]] as Array<[Point, number]>) {
      // Its outer face is 0.30 m away square to it: 0.30 × √(1 + 0.1575²) = 0.3037 m along the line of the annex.
      near(start, [6 + 0.1575 * y + 0.3037, y])
    }
  })

  test('the end of a wall is pulled onto it', () => {
    const hand = site([...BOX, wallAt('fence', [[8, 2], [11, 2]])])
    hand.board.select(['fence'])
    hand.drag([8, 2], [6.34, 2.01])
    expect(hand.wall('fence').path.points).toEqual([[6.3, 2], [11, 2]])
  })

  test('a wall that goes inside from there begins on the other side', () => {
    const hand = site(BOX)
    hand.board.setTool('wall')
    hand.board.choose({ wall: PARTITION })
    hand.tap([6.33, 2], [3, 2], [3, 2])
    expect(hand.walls().slice(4)).toEqual([[[6, 2], [3, 2]]])
    expect(analyse(hand.session.project).warnings).toEqual([])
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
