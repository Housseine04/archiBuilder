import { describe, expect, test } from 'vitest'
import { modelOf } from '../src/library'
import { analyse, type Item, type Opening, type Point, type Railing, type Slab, type Stair } from '../src/project'
import { BOX, given, itemAt, openingAt, roomAt, site, slabAt, wallAt, type Site } from './edit-hand'

const position = (hand: Site, id: string) => {
  const { position: at } = hand.element<Opening>(id)
  return 'value' in at ? Math.round(at.value * 1e4) / 1e4 : undefined
}
/** Selects something, then pulls it. */
const pull = (hand: Site, id: string, from: Point, to: Point) => {
  hand.board.select([id])
  hand.drag(from, to)
}

describe('what a touch selects', () => {
  test('the thing under it, the smallest first, and the next one when it is touched again', () => {
    const hand = site([...BOX, slabAt('floor', [[0, 0], [6, 0], [6, 4], [0, 4]]), openingAt('window', 'south', 1, 1.2), roomAt('room', 'Séjour', [3, 2])])
    hand.tap([1.5, -0.1])
    expect(hand.board.state().selected).toEqual(['window'])
    hand.tap([1.5, -0.1])
    expect(hand.board.state().selected).toEqual(['south'])
    hand.tap([1.5, -0.1])
    expect(hand.board.state().selected).toEqual(['window'])
    hand.tap([5, 3])
    expect(hand.board.state().selected).toEqual(['floor'])
    hand.tap([20, 20])
    expect(hand.board.state().selected).toEqual([])
    expect(hand.steps()).toEqual([])
  })

  test('several things, one after the other with the key that adds, or with a frame around them', () => {
    const hand = site(BOX)
    for (const at of [[3, -0.1], [6.1, 2], [3, -0.1]] as Point[]) {
      hand.press(at, { isStraight: true })
      hand.release(at, { isStraight: true })
    }
    expect(hand.board.state().selected).toEqual(['east'])
    hand.drag([-1, -1], [7, 1])
    expect(hand.board.state().selected).toEqual(['south'])
    hand.drag([-1, -1], [7, 5])
    expect([...hand.board.state().selected].sort()).toEqual(['east', 'north', 'south', 'west'])
  })

  test('an element that disappears is no longer selected', () => {
    const hand = site(BOX)
    hand.board.select(['south', 'east'])
    hand.session.run([{ do: 'remove', from: 'elements', id: 'south' }], { author: 'architect', label: 'Supprimer' })
    hand.board.update(hand.session.project)
    expect(hand.board.state().selected).toEqual(['east'])
  })
})

describe('walls', () => {
  test('pulled sideways, a wall stays parallel, and the walls that meet it follow along their own line', () => {
    const hand = site([...BOX, openingAt('window', 'east', 1, 1.2)])
    hand.board.select(['north'])
    hand.press([3, 4.1])
    hand.move([3.2, 4.6])
    // Before the hand lets go: the wall, the lengths of the two walls that follow, and the distance to the wall across. 4 + 0.5 = 4.5 m.
    expect(hand.measures().filter((value) => value === 4.5)).toHaveLength(3)
    expect(hand.walls()[2]).toEqual([[6, 4], [0, 4]])
    hand.release([3.2, 4.6])
    expect(hand.walls()).toEqual([[[0, 0], [6, 0]], [[6, 0], [6, 4.5]], [[6, 4.5], [0, 4.5]], [[0, 4.5], [0, 0]]])
    // The window keeps its distance to the corner that did not move.
    expect(position(hand, 'window')).toBe(1)
    expect(hand.steps()).toEqual(['Déplacer le mur'])
    hand.undo()
    expect(hand.walls()[2]).toEqual([[6, 4], [0, 4]])
  })

  test('an opening keeps its distance to the corner that stays, when the wall starts at the one that moves', () => {
    const hand = site([...BOX, openingAt('window', 'west', 1, 1.2)])
    // The west wall starts at the north corner. Pulled up by 0.50 m, that corner goes away from the window: 1 + 0.5 = 1.5 m.
    pull(hand, 'north', [3, 4.1], [3, 4.6])
    expect(position(hand, 'window')).toBe(1.5)
  })

  test('a wall between two slanted walls stays parallel and changes its length', () => {
    const hand = site([wallAt('base', [[0, 0], [6, 0]]), wallAt('left', [[0, 0], [1, 2]]), wallAt('right', [[6, 0], [4, 2]]), wallAt('top', [[1, 2], [4, 2]])])
    pull(hand, 'top', [2.5, 2], [2.5, 1])
    // At half the height, the sides are half way: x = 0.5 and x = 5.
    expect(hand.wall('top').path.points).toEqual([[0.5, 1], [5, 1]])
    expect(hand.wall('left').path.points).toEqual([[0, 0], [0.5, 1]])
    expect(hand.wall('right').path.points).toEqual([[6, 0], [5, 1]])
  })

  test('a partition that ends on a wall follows it, and slides along it', () => {
    const hand = site([...BOX, wallAt('middle', [[3, 0], [3, 4]])])
    pull(hand, 'north', [5, 4.1], [5, 3.6])
    expect(hand.wall('middle').path.points).toEqual([[3, 0], [3, 3.5]])
    pull(hand, 'middle', [3, 2], [3.5, 2])
    expect(hand.wall('middle').path.points).toEqual([[3.5, 0], [3.5, 3.5]])
    expect(hand.wall('south').path.points).toEqual([[0, 0], [6, 0]])
    expect(analyse(hand.session.project).warnings).toEqual([])
  })

  test('a corner is one handle for all the walls that meet there', () => {
    const hand = site([...BOX, wallAt('outside', [[6, 4], [8, 4]])])
    hand.board.select(['east'])
    expect(hand.board.state().overlay.filter((one) => one.kind === 'handle' && one.at[0] === 6 && one.at[1] === 4)).toHaveLength(1)
    hand.drag([6, 4], [7, 5])
    expect(hand.wall('east').path.points).toEqual([[6, 0], [7, 5]])
    expect(hand.wall('north').path.points).toEqual([[7, 5], [0, 4]])
    expect(hand.wall('outside').path.points).toEqual([[7, 5], [8, 4]])
    hand.undo()
    expect(hand.wall('east').path.points).toEqual([[6, 0], [6, 4]])
  })

  test('a typed length keeps the start, and takes the next walls with it', () => {
    const hand = site(BOX)
    hand.board.select(['south'])
    expect(hand.figure('length')).toBe(6)
    expect(hand.board.type('length', 7.25)).toBeNull()
    expect(hand.walls()).toEqual([[[0, 0], [7.25, 0]], [[7.25, 0], [7.25, 4]], [[7.25, 4], [0, 4]], [[0, 4], [0, 0]]])
    expect(hand.board.type('length', 0)).toMatch(/longueur|10 cm/)
    expect(hand.steps()).toHaveLength(1)
  })

  test('a wall is not pulled until it disappears', () => {
    const hand = site(BOX)
    hand.board.select(['north'])
    hand.press([3, 4.1])
    hand.move([3, 0.1])
    expect(hand.hint().isRefusal).toBe(true)
    hand.release([3, 0.1])
    expect(hand.hint().isRefusal).toBe(true)
    expect(hand.walls()[2]).toEqual([[6, 4], [0, 4]])
    expect(hand.steps()).toEqual([])
  })

  // An L in one wall, 4 m then 3 m, with a window on each side.
  const ANGLE = [wallAt('angle', [[0, 0], [4, 0], [4, 3]]), openingAt('low', 'angle', 1, 1), openingAt('high', 'angle', 5, 1)]

  test.each([
    ['the corner onto its other end', [4, 0], [4, 3]],
    ['the corner onto its start', [4, 0], [0, 0]],
    ['the start onto the corner', [0, 0], [4, 0]],
    ['a side onto the start of the other one', [4, 1.5], [0, 1.5]],
  ] as Array<[string, Point, Point]>)('a side with openings is refused once nothing is left of it: %s', (_, from, to) => {
    const hand = site(ANGLE)
    const before = JSON.stringify(hand.session.project)
    pull(hand, 'angle', from, to)
    expect(hand.hint()).toEqual({ text: 'Un mur fait au moins 10 cm.', isRefusal: true })
    expect(JSON.stringify(hand.session.project)).toBe(before)
  })

  // A partition 0.10 m thick in a house of 6 m by 4 m: 5.20 m on its west, and 6 − 5.20 − 0.10 = 0.70 m on its east.
  const SPLIT = [...BOX, wallAt('split', [[5.25, 0], [5.25, 4]]), roomAt('living', 'Séjour', [2, 2])]

  test('the distance to the wall on each side is shown, and can be typed', () => {
    const hand = site(SPLIT)
    hand.board.select(['split'])
    expect(hand.board.state().entries.map(({ label, value }) => [label, value])).toEqual([
      ['Longueur du mur', 4], ["Jusqu'au mur à gauche", 5.2], ["Jusqu'au mur à droite", 0.7],
    ])
    expect(hand.measures()).toEqual([4, 5.2, 0.7])
    const east = hand.board.state().entries[2]!.field
    expect(hand.board.type(east, 0.9)).toBeNull()
    expect(hand.wall('split').path.points).toEqual([[5.05, 0], [5.05, 4]])
    expect(hand.areas()).toEqual({ Séjour: 20 })
    // While the hand pulls the wall, the figure follows, and the one that is typed wins.
    hand.press([5.05, 1])
    hand.move([4.5, 1])
    expect(hand.figure('aside-0')).toBe(4.45)
    expect(hand.measures()).toContain(4.45)
    expect(hand.board.type('aside-0', 4.8)).toBeNull()
    hand.release([4.5, 1])
    expect(hand.wall('split').path.points).toEqual([[4.85, 0], [4.85, 4]])
    expect(hand.steps()).toEqual(['Modifier le mur', 'Déplacer le mur'])
    // Outside there is nothing to measure.
    hand.board.select(['south'])
    expect(hand.board.state().entries.map(({ label, value }) => [label, value])).toEqual([['Longueur du mur', 6], ["Jusqu'au mur en haut", 4]])
  })

  test('what a typed length moves is shown before it is kept, and the architect chooses the end that stays', () => {
    const hand = site([...SPLIT, roomAt('bedroom', 'Chambre', [5.6, 2])])
    hand.board.select(['south'])
    expect(hand.board.state().entries[0]!.ends).toEqual(['à gauche', 'à droite'])
    const ghosts = () => hand.board.state().overlay.flatMap((one) => (one.kind === 'ghost' ? one.rings.flat() : [])).map(([x]) => Math.round(x * 100) / 100)
    hand.board.preview({ field: 'length', value: 6.5 })
    // The east wall would go from 6 to 6.50 m, and its outside face to 6.80 m.
    expect(Math.max(...ghosts())).toBe(6.8)
    hand.board.preview({ field: 'length', value: 6.5, stays: 'end' })
    expect([Math.min(...ghosts()), Math.max(...ghosts())]).toEqual([-0.8, 6.3])
    hand.board.preview({ field: 'length', value: 0.05 })
    expect(hand.hint()).toEqual({ text: 'Un mur fait au moins 10 cm.', isRefusal: true })
    hand.board.preview(null)
    expect(ghosts()).toEqual([])
    expect(hand.steps()).toEqual([])

    expect(hand.board.type('length', 6.5, 'end')).toBeNull()
    expect(hand.walls().slice(0, 4)).toEqual([[[-0.5, 0], [6, 0]], [[6, 0], [6, 4]], [[6, 4], [-0.5, 4]], [[-0.5, 4], [-0.5, 0]]])
    // The bedroom did not change: 0.70 × 4 = 2.80 m². The living room is 0.50 m wider: 5.70 × 4 = 22.80 m².
    expect(hand.areas()).toEqual({ Séjour: 22.8, Chambre: 2.8 })
  })

  test('a typed distance replaces the hand, in the direction where it goes', () => {
    const hand = site(BOX)
    hand.board.select(['north'])
    hand.press([3, 4.1])
    hand.move([3.1, 4.3])
    expect(hand.figure('shift')).toBeCloseTo(0.2, 6)
    expect(hand.board.type('shift', 0.835)).toBeNull()
    // 4 + 0.835 = 4.835 m. The gesture is over: what the hand does after it changes nothing.
    hand.move([3, 5])
    hand.release([3, 5])
    expect(hand.wall('north').path.points).toEqual([[6, 4.835], [0, 4.835]])
    expect(hand.steps()).toHaveLength(1)
  })

  test('a wall alone goes where the hand goes', () => {
    const hand = site([wallAt('alone', [[0, 0], [3, 0]])])
    pull(hand, 'alone', [1, 0], [2, 1.5])
    expect(hand.wall('alone').path.points).toEqual([[1, 1.5], [4, 1.5]])
  })

  test('a whole house moved by a frame keeps its shape', () => {
    const hand = site([...BOX, openingAt('window', 'west', 1, 1.2)])
    hand.drag([-1, -1], [7, 5])
    hand.drag([3, 4.1], [5, 5.1])
    expect(hand.walls()).toEqual([[[2, 1], [8, 1]], [[8, 1], [8, 5]], [[8, 5], [2, 5]], [[2, 5], [2, 1]]])
    expect(position(hand, 'window')).toBe(1)
    expect(hand.steps()).toEqual(['Déplacer 4 éléments'])
  })
})

describe('openings', () => {
  const start = () => site([...BOX, openingAt('window', 'south', 1, 1.2), openingAt('other', 'south', 4, 1)])

  test('slide along their wall, with the distances on both sides', () => {
    const hand = start()
    hand.board.select(['window'])
    // From the corner to the window 1 m, and from the window to the next one 4 − 2.2 = 1.8 m.
    expect([hand.figure('before'), hand.figure('after')].map((value) => value?.toFixed(3))).toEqual(['1.000', '1.800'])
    hand.press([1.5, 0])
    hand.move([1.9, 0.3])
    expect([hand.figure('before'), hand.figure('after')].map((value) => value?.toFixed(3))).toEqual(['1.400', '1.400'])
    hand.release([1.9, 0.3])
    expect(position(hand, 'window')).toBe(1.4)
  })

  test('pass to another wall under the hand', () => {
    const hand = start()
    pull(hand, 'window', [1.6, 0], [6.1, 2.5])
    // The east wall starts at the south corner. The hand was on the middle of the window: 2.5 − 0.6 = 1.9 m.
    expect(hand.element<Opening>('window').wall).toBe('east')
    expect(position(hand, 'window')).toBe(1.9)
    hand.undo()
    expect(hand.element<Opening>('window').wall).toBe('south')
  })

  test('take a typed distance on the wall where the hand brought them', () => {
    const hand = start()
    hand.board.select(['window'])
    hand.press([1.6, 0])
    hand.move([6.1, 2.5])
    expect(hand.board.type('before', 0.75)).toBeNull()
    expect(hand.element<Opening>('window').wall).toBe('east')
    expect(position(hand, 'window')).toBe(0.75)
    expect(hand.steps()).toEqual(['Déplacer la fenêtre'])
  })

  test('do not go over another one', () => {
    const hand = start()
    hand.board.select(['window'])
    hand.press([1.6, 0])
    hand.move([4.5, 0])
    expect(hand.hint().isRefusal).toBe(true)
    hand.release([4.5, 0])
    expect(position(hand, 'window')).toBe(1)
  })

  test('take a typed distance, from either side', () => {
    const hand = start()
    hand.board.select(['window'])
    hand.board.type('after', 0.5)
    // 4 − 0.5 − 1.2 = 2.3 m.
    expect(position(hand, 'window')).toBe(2.3)
    hand.board.type('before', 0.35)
    expect(position(hand, 'window')).toBe(0.35)
    expect(hand.board.type('before', 5)).not.toBeNull()
    expect(position(hand, 'window')).toBe(0.35)
  })
})

describe('furniture', () => {
  // With its frame, the double bed of the library is 1.70 m wide and 2.10 m deep. Its back is towards +y.
  const [width, depth] = modelOf('bed-double')!.size
  const start = () => site([...BOX, itemAt('bed', 'bed-double', [3, 2])])

  test('with its back against a wall, goes to another one and turns with it', () => {
    const hand = start()
    // The inside face of the north wall is at y = 4: the middle of the bed stops half a depth before it.
    pull(hand, 'bed', [3, 2], [3, 2.9])
    expect(hand.element<Item>('bed')).toMatchObject({ at: [3, 4 - depth / 2], rotation: 0 })
    // The inside face of the east wall is at x = 6: its back turns to +x, and its middle stops half a depth before it.
    pull(hand, 'bed', [3, 3], [5.2, 2])
    const bed = hand.element<Item>('bed')
    expect(bed.rotation).toBe(270)
    expect(bed.at[0]).toBeCloseTo(6 - depth / 2, 6)
    // Its back touches.
    expect(hand.figure('wall-0')).toBeCloseTo(0, 6)
    // On its sides, the nearest of the north and south walls.
    expect(hand.figure('wall-1')).toBeCloseTo(Math.min(bed.at[1], 4 - bed.at[1]) - width / 2, 3)
  })

  test('takes a typed distance to a wall', () => {
    const hand = start()
    pull(hand, 'bed', [3, 2], [2.5, 2.9])
    // 1.50 m from the west wall to the left side of the bed.
    hand.board.type('wall-1', 1.5)
    expect(hand.element<Item>('bed').at[0]).toBeCloseTo(1.5 + width / 2, 6)
    expect(hand.board.type('wall-1', -1)).toBe('Il faut une distance positive.')
  })

  test('turns by its handle in steps of 15 degrees, or freely', () => {
    const hand = start()
    hand.board.select(['bed'])
    const handle = hand.board.state().overlay.find((one) => one.kind === 'handle' && one.shape === 'turn') as { at: Point }
    // The handle is in front, towards −y. Brought towards +x and 2 degrees up, it turns a quarter.
    expect(handle.at[1]).toBeLessThan(1)
    hand.drag(handle.at, [5, 2.07])
    expect(hand.element<Item>('bed').rotation).toBe(90)
    hand.undo()
    hand.drag(handle.at, [5, 2.07], { isFree: true })
    // atan(0.07 / 2) = 2.0 degrees more.
    expect(hand.element<Item>('bed').rotation).toBeCloseTo(92, 0)
  })
})

describe('floors, stairs, railings, rooms and sections', () => {
  test('a floor moves whole, by a point and by a side', () => {
    const hand = site([slabAt('floor', [[0, 0], [4, 0], [4, 3], [0, 3]])])
    const points = () => hand.element<Slab>('floor').outline.points
    hand.board.select(['floor'])
    hand.drag([4, 3], [5, 4])
    expect(points()).toEqual([[0, 0], [4, 0], [5, 4], [0, 3]])
    hand.undo()
    hand.drag([4, 1.5], [4.6, 1.5])
    expect(points()).toEqual([[0, 0], [4.6, 0], [4.6, 3], [0, 3]])
    hand.undo()
    hand.drag([1, 1], [2, 1.5])
    expect(points()).toEqual([[1, 0.5], [5, 0.5], [5, 3.5], [1, 3.5]])
    expect(hand.steps()).toEqual(['Déplacer la dalle'])
  })

  test('the points of a stair and of a railing are pulled, and a room by its name', () => {
    const stair = { id: 'stair', type: 'stair', storey: 'ground', path: { points: [[0, 0], [4, 0]] }, width: given(1), risers: given(17), from: { level: 'L0' }, to: { level: 'L1' }, thickness: given(0.15) }
    const railing = { id: 'rail', type: 'railing', storey: 'ground', path: { points: [[0, 5], [3, 5]] }, base: { level: 'L0' }, height: given(1.02), style: 'bars' }
    const hand = site([{ do: 'add', to: 'elements', entry: stair }, { do: 'add', to: 'elements', entry: railing }, roomAt('room', 'Séjour', [8, 8])])
    pull(hand, 'stair', [4, 0], [4.5, 0])
    expect(hand.element<Stair>('stair').path.points).toEqual([[0, 0], [4.5, 0]])
    pull(hand, 'rail', [3, 5], [3, 7])
    expect(hand.element<Railing>('rail').path.points).toEqual([[0, 5], [3, 7]])
    pull(hand, 'room', [8, 8], [9, 8])
    expect(hand.session.project.elements.room).toMatchObject({ at: [9, 8] })
  })

  test('a section line moves whole and by its ends', () => {
    const hand = site([{ do: 'add', to: 'sections', entry: { id: 'AA', name: 'Coupe AA', from: [0, 0], to: [6, 0] } }])
    pull(hand, 'AA', [6, 0], [8, 0])
    expect(hand.session.project.sections.AA).toMatchObject({ from: [0, 0], to: [8, 0] })
    pull(hand, 'AA', [3, 0], [3, 2])
    expect(hand.session.project.sections.AA).toMatchObject({ from: [0, 2], to: [8, 2] })
  })
})

describe('what is done with the selection', () => {
  test('a wall is removed with its openings, in one step', () => {
    const hand = site([...BOX, openingAt('window', 'south', 1, 1.2)])
    hand.board.select(['south', 'window'])
    expect(hand.board.remove()).toBeNull()
    expect(Object.keys(hand.session.project.elements).sort()).toEqual(['east', 'north', 'west'])
    expect(hand.board.state().selected).toEqual([])
    hand.undo()
    expect(Object.keys(hand.session.project.elements)).toHaveLength(5)
  })

  test('a copy has its own openings, lies beside, and is selected', () => {
    const hand = site([wallAt('wall', [[0, 0], [4, 0]]), openingAt('door', 'wall', 1, 0.9), itemAt('bed', 'bed-double', [2, 3])])
    hand.board.select(['wall', 'bed'])
    expect(hand.board.duplicate()).toBeNull()
    expect(hand.all('wall')).toHaveLength(2)
    expect(hand.all('opening')).toHaveLength(2)
    const [wall, bed] = hand.board.state().selected
    expect([wall, bed]).not.toContain('wall')
    expect(hand.all('opening').find(({ id }) => id !== 'door')!.wall).toBe(wall)
    expect(hand.wall(wall!).path.points).not.toEqual(hand.wall('wall').path.points)
    expect(hand.steps()).toEqual(['Dupliquer 2 éléments'])
  })

  test('the copy of an opening goes where its wall is free, or nowhere', () => {
    const hand = site([wallAt('wall', [[0, 0], [3, 0]]), openingAt('one', 'wall', 1, 0.9)])
    hand.board.select(['one'])
    expect(hand.board.duplicate()).toBeNull()
    expect(position(hand, hand.board.state().selected[0]!)).toBe(1.9)
    // 3 m hold three openings of 0.90 m: 0, 1 and 1.90. There is no room for a fourth.
    hand.board.select(['one'])
    expect(hand.board.duplicate()).toBeNull()
    expect(position(hand, hand.board.state().selected[0]!)).toBe(0)
    expect(hand.board.duplicate()).toBe("Il n'y a plus de place pour la fenêtre sur ce mur.")
  })

  test('arrows move by small steps, and walls keep to their neighbours', () => {
    const hand = site([...BOX, itemAt('bed', 'bed-double', [3, 2])])
    hand.board.select(['bed'])
    hand.board.nudge([0.01, 0])
    expect(hand.element<Item>('bed').at).toEqual([3.01, 2])
    hand.board.select(['north'])
    hand.board.nudge([0, 0.01])
    expect(hand.wall('east').path.points).toEqual([[6, 0], [6, 4.01]])
  })

  test('a quarter turn goes around the middle', () => {
    const hand = site([slabAt('floor', [[0, 0], [4, 0], [4, 2], [0, 2]])])
    hand.board.select(['floor'])
    hand.board.turn(90)
    // Around (2, 1): 4 by 2 becomes 2 by 4, from x = 1 to 3 and from y = −1 to 3.
    const { points } = hand.element<Slab>('floor').outline
    expect([...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])).toEqual([[1, -1], [1, 3], [3, -1], [3, 3]])
  })

  test('doors change their hinge and their side, and walls and stairs their direction', () => {
    const hand = site([...BOX, openingAt('door', 'south', 1, 0.9, { kind: 'door', leaf: { hinge: 'start', side: 'left' } })])
    hand.board.select(['door'])
    hand.board.flip('hinge')
    hand.board.flip('side')
    expect(hand.element<Opening>('door').leaf).toEqual({ hinge: 'end', side: 'right' })
    hand.board.select(['south'])
    hand.board.flip('direction')
    expect(hand.wall('south').path.points).toEqual([[6, 0], [0, 0]])
    // The door stays where it is along the wall: 6 − 1 − 0.9 = 4.1 m from the other end.
    expect(position(hand, 'door')).toBe(4.1)
    expect(hand.board.flip('hinge')).toBe("Le mur n'a pas de charnière.")
  })

  test('with nothing selected, the board says so', () => {
    const { board } = site()
    for (const does of [() => board.remove(), () => board.duplicate(), () => board.nudge([1, 0]), () => board.turn(90), () => board.flip('side')]) {
      expect(does()).toBe("Choisissez d'abord un élément.")
    }
  })
})
