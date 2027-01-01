import { describe, expect, test } from 'vitest'
import type { Command, Path, Point, Slab } from '../src/project'
import { BOX, FACADE, PARTITION, site, wallAt, type Site } from './edit-hand'

/** Curved walls and outlines: the two ends first, then the middle is pulled. */

const rounded = ({ points, bulges = {} }: Path) => ({
  points: points.map((point) => point.map((value) => Math.round(value * 1e3) / 1e3 + 0)),
  bulges: Object.fromEntries(Object.entries(bulges).map(([i, bulge]) => [i, Math.round(bulge * 1e4) / 1e4])),
})
const drawing = (choice = FACADE, more: Parameters<typeof site>[0] = []) => {
  const hand = site(more)
  hand.board.setTool('wall')
  hand.board.choose({ wall: choice })
  return hand
}
const curved = (id: string, from: Point, to: Point, bulge: number): Command =>
  ({ do: 'add', to: 'elements', entry: { id, type: 'wall', storey: 'ground', path: { points: [from, to], bulges: { 0: bulge } }, ...FACADE! } })
const paths = (hand: Site) => hand.all('wall').map(({ path }) => rounded(path))
const handles = (hand: Site) => hand.board.state().overlay.flatMap((one) => (one.kind === 'handle' ? [one.at.map((value) => Math.round(value * 1e3) / 1e3 + 0)] : []))

describe('the middle of a wall', () => {
  /** 6 m along x, with its middle pulled down by 1.50 m. Radius: (3² + 1.5²) / (2 × 1.5) = 3.75 m. Bulge: 1.5 / 3 = 0.5, to the right. */
  function bow() {
    const hand = drawing()
    hand.tap([0, 0], [6, 0])
    hand.drag([3, 0], [3, -1.5])
    return hand
  }

  test('can be pulled as soon as the wall is there', () => {
    const hand = drawing()
    hand.tap([0, 0], [6, 0])
    expect(handles(hand)).toEqual([[3, 0]])
    hand.drag([3, 0], [3, -1.5])
    expect(paths(hand)).toEqual([{ points: [[0, 0], [6, 0]], bulges: { 0: -0.5 } }])
    expect(handles(hand)).toEqual([[3, -1.5]])
    expect(hand.steps()).toEqual(['Tracer un mur', 'Courber le mur'])
  })

  test('shows the curve, its radius and its length before the hand lets go', () => {
    const hand = drawing()
    hand.tap([0, 0], [6, 0])
    hand.press([3, 0])
    hand.move([3, -1])
    hand.move([3, -1.5])
    // The angle at the centre is 4 × atan(0.5) = 1.8546 rad: 1.8546 × 3.75 = 6.955 m.
    expect(hand.figure('radius')).toBeCloseTo(3.75, 6)
    expect(hand.figure('length')).toBeCloseTo(6.9547, 3)
    expect(hand.board.state().overlay.some(({ kind }) => kind === 'ghost')).toBe(true)
    expect(hand.steps()).toEqual(['Tracer un mur'])
    hand.board.abandon()
    expect(paths(hand)).toEqual([{ points: [[0, 0], [6, 0]], bulges: {} }])
  })

  test('keeps to a radius of whole centimetres', () => {
    const hand = drawing()
    hand.tap([0, 0], [6, 0])
    // 1.52 m aside: (9 + 1.52²) / 3.04 = 3.7205 m, held at 3.72 m.
    hand.drag([3, 0], [3, -1.52])
    expect(hand.figure('radius')).toBeCloseTo(3.72, 6)
  })

  test('holds at half a circle, and comes back to a straight wall', () => {
    const hand = drawing()
    hand.tap([0, 0], [6, 0])
    hand.press([3, 0])
    hand.move([3.01, -2.98])
    expect(hand.hint().text).toBe('Relâchez pour garder un demi-cercle.')
    hand.release([3.01, -2.98])
    expect(paths(hand)[0]!.bulges).toEqual({ 0: -1 })
    hand.drag([3, -3], [3, -0.02])
    expect(paths(hand)).toEqual([{ points: [[0, 0], [6, 0]], bulges: {} }])
  })

  test('holds where the curve goes on from the wall before it', () => {
    const hand = drawing()
    // Along x up to (3, 0), then to (5, 2): a quarter of a circle of 2 m around (3, 2) is tangent to the first wall.
    hand.tap([0, 0], [3, 0])
    hand.drag([5, 2], [5, 2], { isFree: true })
    // Its middle is at 3 + 2 × cos 45° = 4.414 and 2 − 2 × sin 45° = 0.586.
    hand.drag([4, 1], [4.43, 0.58])
    // tan(90° / 4) = 0.4142
    expect(paths(hand)[1]).toEqual({ points: [[3, 0], [5, 2]], bulges: { 0: -0.4142 } })
    expect(hand.figure('radius')).toBeCloseTo(2, 6)
    // The next wall leaves it straight up, in the direction of its end, even when the hand is 3 cm aside.
    hand.tap([5.03, 4])
    expect(paths(hand)[2]).toEqual({ points: [[5, 2], [5, 4]], bulges: {} })
  })

  test('leaves the directions of the plan as they are', () => {
    const hand = bow()
    hand.board.finish()
    // The only wall is curved: the next one is still held along x, 2 cm aside from it.
    hand.tap([0, 2], [4, 2.02])
    expect(paths(hand)[1]).toEqual({ points: [[0, 2], [4, 2]], bulges: {} })
  })

  test('does nothing when it is only touched', () => {
    const hand = drawing()
    hand.tap([0, 0], [6, 0], [3, 0])
    expect(hand.steps()).toEqual(['Tracer un mur'])
    expect(hand.hint().isRefusal).toBe(false)
  })

  test('the radius can be typed: both ends stay', () => {
    const hand = bow()
    expect(hand.board.state().entries.map(({ label }) => label)).toEqual(['Rayon', "Longueur de l'arc"])
    expect(hand.board.type('radius', 5)).toBeNull()
    // Chord 6 m: the arrow is 5 − √(5² − 3²) = 1 m, the bulge 1 / 3.
    expect(paths(hand)).toEqual([{ points: [[0, 0], [6, 0]], bulges: { 0: -0.3333 } }])
    expect(hand.figure('radius')).toBeCloseTo(5, 6)
  })

  test('a radius under half the distance between the ends is refused', () => {
    const hand = bow()
    expect(hand.board.type('radius', 2.9)).toBe('Le rayon doit faire au moins la moitié de la distance entre les deux bouts : 3,00 m.')
    expect(paths(hand)[0]!.bulges).toEqual({ 0: -0.5 })
  })

  test('the length can be typed: the radius and the start stay, the end goes along the circle', () => {
    const hand = bow()
    hand.board.type('radius', 5)
    // It leaves (0, 0) at asin(3 / 5) = 36.87° under x. A quarter of the circle is 5 × π / 2 = 7.854 m long, and its chord
    // of 5 × √2 = 7.071 m turns 45° up from there, to 8.13°: it ends at 7.071 × cos 8.13° = 7 and 7.071 × sin 8.13° = 1.
    expect(hand.board.type('length', (5 * Math.PI) / 2)).toBeNull()
    expect(paths(hand)).toEqual([{ points: [[0, 0], [7, 1]], bulges: { 0: -0.4142 } }])
    expect(hand.figure('radius')).toBeCloseTo(5, 4)
    // All of the circle is 2 × π × 5 = 31.4 m.
    expect(hand.board.type('length', 32)).toBe('Avec un rayon de 5,00 m, un arc aussi long se refermerait sur lui-même.')
  })

  test('undo makes it straight again, and the line goes on', () => {
    const hand = bow()
    hand.undo()
    expect(paths(hand)).toEqual([{ points: [[0, 0], [6, 0]], bulges: {} }])
    expect(handles(hand)).toEqual([[3, 0]])
    hand.redo()
    expect(handles(hand)).toEqual([[3, -1.5]])
    hand.tap([6, 4])
    expect(paths(hand)).toHaveLength(2)
    hand.board.back()
    expect(paths(hand)).toEqual([{ points: [[0, 0], [6, 0]], bulges: { 0: -0.5 } }])
  })
})

describe('walls that a curve meets', () => {
  test('a curve stops against the wall that it crosses, and goes on after it', () => {
    // A partition from (3, −3) to (3, −1): the straight wall passes above it, the curve crosses it at (3, −1.5).
    const hand = drawing(PARTITION, [wallAt('there', [[3, -3], [3, -1]])])
    hand.tap([0, 0], [6, 0])
    expect(paths(hand)).toHaveLength(2)
    hand.drag([3, 0], [3, -1.5])
    // Two halves of the arc: tan(atan(0.5) / 2) = 0.2361.
    expect(paths(hand).slice(1)).toEqual([
      { points: [[0, 0], [3, -1.5]], bulges: { 0: -0.2361 } }, { points: [[3, -1.5], [6, 0]], bulges: { 0: -0.2361 } },
    ])
    hand.undo()
    expect(paths(hand).slice(1)).toEqual([{ points: [[0, 0], [6, 0]], bulges: {} }])
    hand.redo()
    expect(handles(hand)).toEqual([[3, -1.5]])
    // Typed again as one line: 3.75 m becomes 5 m, and the curve passes at (3, −1), where the partition ends.
    hand.board.type('radius', 5)
    expect(paths(hand).slice(1)).toEqual([{ points: [[0, 0], [6, 0]], bulges: { 0: -0.3333 } }])
  })

  test('a curve is not drawn twice at the same place', () => {
    const hand = drawing(PARTITION)
    hand.tap([0, 0], [6, 0])
    hand.drag([3, 0], [3, -1.5])
    hand.board.finish()
    hand.tap([0, 0], [6, 0])
    hand.drag([3, 0], [3, -1.5])
    expect(hand.hint()).toEqual({ text: 'Un mur est déjà à cet endroit.', isRefusal: true })
    expect(paths(hand)).toHaveLength(2)
  })
})

describe('the last wall of a closed line', () => {
  test.each([['with the inside on its left', [[0, 0], [6, 0], [6, 4], [0, 4]]], ['the other way', [[6, 4], [6, 0], [0, 0], [0, 4]]]] as [string, Point[]][])(
    'can still be curved, drawn %s', (_, corners) => {
      const hand = drawing()
      hand.tap(...corners, corners[0]!)
      expect(hand.board.state().isDrawing).toBe(false)
      const [x, y] = [0, 1].map((axis) => (corners[3]![axis]! + corners[0]![axis]!) / 2) as [number, number]
      // 1 m outwards: to the left of the first box, and above the second one.
      const isWest = x === 0
      hand.drag([x, y], isWest ? [x - 1, y] : [x, y + 1])
      hand.board.setTool('room')
      hand.board.choose({ room: { name: 'Pièce', use: 'interior' } })
      hand.tap([3, 2])
      // The line is the left face of the walls. Drawn with the inside on its left, it is the inside face: 6 × 4 = 24 m², and the part under the curve:
      // chord 4, arrow 1, radius (4 + 1) / 2 = 2.5, angle 4 × atan(0.5) = 1.8546: 2.5² / 2 × (1.8546 − sin 1.8546) = 2.7956 m².
      // Drawn the other way, it is the outside face, and the walls take 0.30 m inside. North: chord 6, arrow 1, radius (9 + 1) / 2 = 5, centre (3, 0).
      // From x = 0.3 to 5.7, between y = 0.3 and the inside face of radius 4.7: 2.7 × √(4.7² − 2.7²) + 4.7² × asin(2.7 / 4.7) − 5.4 × 0.3 = 22.2852 m².
      expect(hand.areas().Pièce).toBeCloseTo(isWest ? 26.7956 : 22.2852, 3)
      expect(hand.steps().slice(0, 5)).toEqual([...Array(4).fill('Tracer un mur'), 'Courber le mur'])
    })

  test('is left alone by the next touch elsewhere', () => {
    const hand = drawing()
    hand.tap([0, 0], [6, 0], [6, 4], [0, 4], [0, 0])
    hand.board.choose({ wall: PARTITION })
    hand.tap([4, 0], [4, 4], [4, 4])
    expect(paths(hand)).toHaveLength(5)
    expect(paths(hand).every(({ bulges }) => Object.keys(bulges).length === 0)).toBe(true)
  })
})

describe('an outline', () => {
  const slabs = (hand: Site) => hand.all('slab').map(({ outline }) => rounded(outline))
  const floor = (more: Parameters<typeof site>[0] = []) => {
    const hand = site(more)
    hand.board.setTool('slab')
    hand.board.choose({ slab: { assembly: 'floor', level: 'L0' } })
    return hand
  }

  test('has curved sides, with the one that closes it', () => {
    const hand = floor()
    hand.tap([0, 0], [6, 0], [6, 4], [0, 4])
    expect(handles(hand)).toEqual([[3, 0], [6, 2], [3, 4], [0, 2]])
    hand.drag([3, 0], [3, -1.5])
    hand.drag([0, 2], [-1, 2])
    expect(hand.steps()).toEqual([])
    hand.tap([0, 0])
    expect(slabs(hand)).toEqual([{ points: [[0, 0], [6, 0], [6, 4], [0, 4]], bulges: { 0: -0.5, 3: -0.5 } }])
    expect(hand.steps()).toEqual(['Tracer la dalle'])
  })

  test('once chosen, has the mark of a curved side on the curve', () => {
    const hand = floor()
    hand.tap([0, 0], [6, 0], [6, 4], [0, 4])
    hand.drag([3, 0], [3, -1.5])
    hand.tap([0, 0])
    hand.board.setTool('select')
    hand.board.select([hand.all('slab')[0]!.id])
    expect(handles(hand)).toContainEqual([3, -1.5])
    expect(handles(hand)).toContainEqual([6, 2])
    expect(handles(hand)).not.toContainEqual([3, 0])
  })

  test('takes a typed radius, and a typed length for its last side', () => {
    const hand = floor()
    hand.tap([0, 0], [6, 0])
    hand.drag([3, 0], [3, -1.5])
    hand.board.type('radius', 5)
    hand.board.type('length', (5 * Math.PI) / 2)
    // As for the wall above: the quarter of a circle of 5 m ends at (7, 1).
    hand.tap([7, 5], [0, 5], [0, 0])
    expect(slabs(hand)).toEqual([{ points: [[0, 0], [7, 1], [7, 5], [0, 5]], bulges: { 0: -0.4142 } }])
  })

  test('the length of a side between two others is not offered', () => {
    const hand = floor()
    hand.tap([0, 0], [6, 0], [6, 4], [0, 4])
    hand.drag([3, 0], [3, -1.5])
    expect(hand.board.state().entries.map(({ field }) => field)).toEqual(['radius'])
  })

  test('two points are enough when the side between them is curved', () => {
    const hand = floor()
    hand.tap([0, 0], [6, 0])
    hand.drag([3, 0], [3, -3])
    hand.tap([0, 0])
    expect(slabs(hand)).toEqual([{ points: [[0, 0], [6, 0]], bulges: { 0: -1 } }])
  })

  test('another point takes the place of the side that closed it', () => {
    const hand = floor()
    hand.tap([0, 0], [6, 0], [6, 4])
    // The closing side from (6, 4) to (0, 0) is pulled, then the outline goes on.
    hand.drag([3, 2], [2, 3.5])
    hand.tap([0, 4], [0, 0])
    expect(slabs(hand)).toEqual([{ points: [[0, 0], [6, 0], [6, 4], [0, 4]], bulges: {} }])
  })

  test('that crosses itself by a curve is refused', () => {
    const hand = floor()
    hand.tap([0, 0], [6, 0], [6, 1], [0, 1])
    hand.drag([3, 0], [3, 2])
    hand.tap([0, 0])
    expect(hand.hint()).toEqual({ text: 'Ce contour se croise lui-même.', isRefusal: true })
    expect(slabs(hand)).toEqual([])
  })

  test('that follows curved walls has their arcs', () => {
    const bowed = BOX.map((command) => (command.do === 'add' && command.entry.id === 'south' ? curved('south', [0, 0], [6, 0], -0.5) : command))
    const hand = floor(bowed)
    hand.tap([3, 2])
    const [slab] = hand.all('slab') as [Slab]
    expect(Object.values(slab.outline.bulges ?? {})).toHaveLength(1)
    expect(slab.outline.points.length).toBeLessThanOrEqual(6)
    // The outer face is an arc of 3.75 + 0.30 = 4.05 m around the same centre, at y = 3.75 − 1.5 = 2.25.
    const [i, bulge] = Object.entries(slab.outline.bulges!).map(([key, value]) => [Number(key), value] as const)[0]!
    const [from, to] = [slab.outline.points[i]!, slab.outline.points[(i + 1) % slab.outline.points.length]!]
    for (const [x, y] of [from, to]) expect(Math.hypot(x - 3, y - 2.25)).toBeCloseTo(4.05, 4)
    const chord = Math.hypot(to[0] - from[0], to[1] - from[1])
    expect((chord * (1 + bulge * bulge)) / (4 * Math.abs(bulge))).toBeCloseTo(4.05, 4)
  })

  test('that follows the curved walls of the storey below has their arcs too', () => {
    const hand = floor(BOX.map((command) => (command.do === 'add' && command.entry.id === 'south' ? curved('south', [0, 0], [6, 0], -0.5) : command)))
    hand.board.setStorey('first')
    hand.board.choose({ slab: { assembly: 'floor', level: 'L1' } })
    hand.tap([3, 2])
    // Those walls end where this floor is: it stays between them, and its arc is that of their inside face, of 3.75 m.
    const { points, bulges = {} } = hand.all('slab')[0]!.outline
    expect(Object.keys(bulges)).toHaveLength(1)
    expect(points.length).toBeLessThanOrEqual(6)
    for (const at of [Number(Object.keys(bulges)[0]), Number(Object.keys(bulges)[0]) + 1]) {
      const [x, y] = points[at % points.length]!
      expect(Math.hypot(x - 3, y - 2.25)).toBeCloseTo(3.75, 4)
    }
  })

  test('that follows a round tower is a circle', () => {
    // Two half circles of 3 m, anticlockwise, with the inside on their left: the outer face is at 3.30 m.
    const hand = floor([curved('one', [0, 0], [6, 0], -1), curved('two', [6, 0], [0, 0], -1)])
    hand.tap([3, 0])
    const [slab] = hand.all('slab') as [Slab]
    expect(slab.outline.points.length).toBeLessThanOrEqual(3)
    expect(Object.keys(slab.outline.bulges!)).toHaveLength(slab.outline.points.length)
    for (const [x, y] of slab.outline.points) expect(Math.hypot(x - 3, y)).toBeCloseTo(3.3, 6)
  })
})
