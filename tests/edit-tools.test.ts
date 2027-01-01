import { describe, expect, test } from 'vitest'
import { modelOf } from '../src/library'
import { analyse, type Command, type Footing, type Item, type Opening, type Point, type Railing, type Roof, type Slab, type Stair } from '../src/project'
import type { Choices } from '../src/edit/types'
import { BOX, FACADE, given, openingAt, roomAt, site, slabAt, unknown, wallAt, type Site } from './edit-hand'

const WINDOW: Choices['opening'] = { kind: 'window', width: given(1.2), height: given(1.2), sill: given(0.9) }
const OPEN: Choices['opening'] = { kind: 'window', width: unknown, height: unknown, sill: unknown }
const DOOR: Choices['opening'] = { kind: 'door', width: given(0.9), height: given(2.1), sill: given(0) }
const positionOf = ({ position }: Opening) => ('value' in position ? Math.round(position.value * 1e4) / 1e4 : undefined)
/** The corners in a fixed order, whatever the way they were drawn. */
const sorted = (points: readonly Point[]) => [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])

describe('openings', () => {
  const start = (opening = WINDOW, more: Command[] = []) => {
    const hand = site([...BOX, ...more])
    hand.board.setTool('opening')
    hand.board.choose({ opening })
    return hand
  }

  test('show their distances while the hand passes, and are placed where it lets go', () => {
    const hand = start()
    hand.hover([2.1, -0.1])
    // The hand is on the middle: 2.1 − 0.6 = 1.5 m from the start, and 6 − 1.5 − 1.2 = 3.3 m to the end.
    expect(hand.measures()).toEqual(expect.arrayContaining([1.5, 3.3]))
    expect(hand.all('opening')).toEqual([])
    hand.tap([2.1, -0.1])
    const [window] = hand.all('opening')
    expect(positionOf(window!)).toBe(1.5)
    expect(window).toMatchObject({ wall: 'south', width: given(1.2), sill: given(0.9) })
    expect(hand.steps()).toEqual(['Placer la fenêtre'])
    hand.undo()
    expect(hand.all('opening')).toEqual([])
  })

  test('hold in the middle of the wall', () => {
    const hand = start()
    hand.hover([3.02, -0.1])
    // (6 − 1.2) / 2 = 2.4 m on both sides.
    expect(hand.measures()).toEqual([2.4, 2.4])
    expect(hand.board.state().overlay).toContainEqual(expect.objectContaining({ kind: 'snap', to: 'middle' }))
  })

  test('take a typed distance from the corner', () => {
    const hand = start()
    hand.hover([2, -0.1])
    expect(hand.board.type('before', 0.85)).toBeNull()
    expect(positionOf(hand.all('opening')[0]!)).toBe(0.85)
  })

  test('a door opens on the side of the hand, its hinge towards the nearest corner', () => {
    const hand = start(DOOR)
    // The south wall runs to +x with the inside of the house on its left. It goes from y = 0 to y = −0.30.
    hand.tap([1, -0.05], [5, -0.05], [3, -0.25])
    const leaves = hand.all('opening').map((door) => [positionOf(door), door.leaf])
    expect(leaves).toEqual([
      [0.55, { hinge: 'start', side: 'left' }], [4.55, { hinge: 'end', side: 'left' }], [2.55, { hinge: 'start', side: 'right' }],
    ])
  })

  test('are refused over another one, past the end and away from a wall', () => {
    const hand = start(WINDOW, [openingAt('first', 'south', 1, 1.2)])
    hand.hover([1.5, -0.1])
    expect(hand.hint().isRefusal).toBe(true)
    hand.tap([1.5, -0.1])
    expect(hand.hint()).toEqual({ text: 'Il y a déjà une fenêtre à cet endroit du mur.', isRefusal: true })
    hand.tap([3, 2])
    expect(hand.hint()).toEqual({ text: 'Touchez un mur.', isRefusal: true })
    hand.board.choose({ opening: { ...WINDOW, width: given(5) } })
    hand.tap([6.1, 2])
    expect(hand.hint()).toMatchObject({ isRefusal: true })
    expect(hand.all('opening')).toHaveLength(1)
    expect(hand.steps()).toEqual([])
  })

  test('without a known width are placed, and the board says that it is missing', () => {
    const hand = start({ ...WINDOW, width: unknown })
    hand.hover([2, -0.1])
    expect(hand.hint()).toEqual({ text: "Touchez pour poser la fenêtre. Sa largeur n'est pas donnée : elle restera à préciser.", isRefusal: false })
    hand.tap([2, -0.1])
    expect(hand.all('opening')[0]).toMatchObject({ width: unknown, position: given(2) })
  })

  test('what is given right after one was placed answers its questions, around the place that was touched', () => {
    const hand = start(OPEN)
    hand.tap([2, -0.1])
    hand.board.choose({ opening: { ...OPEN, width: given(1.2) } })
    // Half of 1.20 m on each side of the touched place, at 2 m: from 1.40 to 2.60 m.
    const [window] = hand.all('opening')
    expect(window).toMatchObject({ width: given(1.2), height: unknown })
    expect(window).not.toHaveProperty('anchor')
    expect(positionOf(window!)).toBe(1.4)
    hand.board.choose({ opening: { ...OPEN, width: given(1.2), height: given(1.1) } })
    expect(hand.all('opening')[0]).toMatchObject({ height: given(1.1), sill: unknown })
    expect(hand.steps()).toEqual(['Placer la fenêtre', 'Compléter la fenêtre', 'Compléter la fenêtre'])
    // What is given is offered for the next one, and what it replaces in the bar does not change the one that has it.
    hand.board.choose({ opening: { ...OPEN, width: given(0.8), height: given(1.1) } })
    expect(hand.all('opening')[0]).toMatchObject({ width: given(1.2) })
    hand.undo()
    hand.undo()
    expect(hand.all('opening')[0]).toMatchObject({ width: unknown, position: given(2), anchor: 'middle' })
  })

  test('whose width is answered later opens around the place that was touched, or from the jamb that was typed', () => {
    const answered = (place: (hand: Site) => void) => {
      const hand = start(OPEN)
      place(hand)
      hand.board.select([])
      const { id } = hand.all('opening')[0]!
      const question = analyse(hand.session.project).questions.find(({ concerns }) => concerns.some((one) => one.id === id && one.field?.[0] === 'width'))!
      hand.session.run([{ do: 'answer', question: question.id, value: 1.2 }], { author: 'architect', label: 'Réponse' })
      return positionOf(hand.element<Opening>(id))
    }
    expect(answered((hand) => hand.tap([2, -0.1]))).toBe(1.4)
    // 1.50 m from the corner at the start, then 1.50 m from the one at the end: 6 − 1.5 − 1.2 = 3.3 m.
    expect(answered((hand) => {
      hand.hover([2, -0.1])
      hand.board.type('before', 1.5)
    })).toBe(1.5)
    expect(answered((hand) => {
      hand.hover([4, -0.1])
      hand.board.type('after', 1.5)
    })).toBe(3.3)
  })

  test('are measured from the corner that one sees, and not from the end of the line of their wall', () => {
    // The wall to the south starts on the far side of a wall of 0.30 m that it shares: its inside corner is at x = 0.30.
    const hand = site([
      wallAt('shared', [[0, 0], [0, -4]], { ...FACADE!, external: false, line: 'right' }),
      wallAt('wall', [[0, -2], [6, -2]], FACADE),
      openingAt('window', 'wall', 0.97, 1.2),
    ])
    hand.board.select(['window'])
    // 0.97 − 0.30 = 0.67 m.
    expect(hand.figure('before')).toBeCloseTo(0.67, 9)
    hand.board.type('before', 0.5)
    expect(positionOf(hand.element<Opening>('window'))).toBe(0.8)
    expect(analyse(hand.session.project).warnings).toEqual([])
    // The hand that goes too far is held at the corner.
    hand.drag([1.4, -2.1], [0.87, -2.1])
    expect(positionOf(hand.element<Opening>('window'))).toBe(0.3)
  })

  test('that stand in the thickness of another wall are pointed out', () => {
    const hand = site([
      wallAt('shared', [[0, 0], [0, -4]], { ...FACADE!, external: false, line: 'right' }),
      wallAt('wall', [[0, -2], [6, -2]], FACADE),
      openingAt('window', 'wall', 0.1, 1.2),
    ])
    // From 0.10 m, where the shared wall goes as far as 0.30 m.
    expect(analyse(hand.session.project).warnings.map(({ text }) => text)).toEqual(["Une fenêtre de l'étage « RDC » entre de 0,20 m dans l'épaisseur d'un autre mur."])
  })
})

describe('floors and roofs', () => {
  const slab: Choices['slab'] = { assembly: 'floor', level: 'L0' }

  test('a stroke draws a rectangle, and both sides can be typed', () => {
    const hand = site()
    hand.board.setTool('slab')
    hand.board.choose({ slab })
    hand.drag([0, 0], [4, 3])
    expect(sorted(hand.all('slab')[0]!.outline.points)).toEqual([[0, 0], [0, 3], [4, 0], [4, 3]])
    hand.board.select([])
    hand.press([10, 0])
    hand.move([12, 1])
    hand.board.type('width', 3.45)
    expect(hand.all('slab')).toHaveLength(1)
    hand.board.type('depth', 1.1)
    expect(sorted(hand.all('slab')[1]!.outline.points)).toEqual([[10, 0], [10, 1.1], [13.45, 0], [13.45, 1.1]])
    hand.release([12, 1])
    expect(hand.all('slab')).toHaveLength(2)
  })

  test('point by point, until the first point is touched again', () => {
    const hand = site()
    hand.board.setTool('slab')
    hand.board.choose({ slab })
    hand.tap([0, 0], [4, 0], [4, 3], [2, 3], [2, 5], [0, 5])
    expect(hand.all('slab')).toEqual([])
    hand.tap([0, 0])
    expect(hand.all('slab')[0]!.outline.points).toEqual([[0, 0], [4, 0], [4, 3], [2, 3], [2, 5], [0, 5]])
    expect(hand.steps()).toEqual(['Tracer la dalle'])
  })

  test('an outline that crosses itself is refused', () => {
    const hand = site()
    hand.board.setTool('slab')
    hand.board.choose({ slab })
    hand.tap([0, 0], [4, 0], [0, 3], [4, 3])
    hand.board.finish()
    expect(hand.hint()).toEqual({ text: 'Ce contour se croise lui-même.', isRefusal: true })
    expect(hand.all('slab')).toEqual([])
  })

  test('a touch inside the façades follows their outside face, as nothing stands below', () => {
    const hand = site(BOX)
    hand.board.setTool('slab')
    hand.board.choose({ slab })
    hand.tap([3, 2])
    // 6 by 4 m inside, and walls of 0.30 m all around.
    expect(sorted(hand.all('slab')[0]!.outline.points)).toEqual([[-0.3, -0.3], [-0.3, 4.3], [6.3, -0.3], [6.3, 4.3]])
  })

  test('a floor above stays between the façades that go up past it', () => {
    const above = BOX.map((command): Command => (command.do === 'add' ? { ...command, entry: { ...command.entry, id: `${command.entry.id}-1`, storey: 'first', base: { level: 'L1' }, top: { level: 'L2' } } } : command))
    const hand = site([...BOX, ...above])
    hand.board.setStorey('first')
    hand.board.setTool('slab')
    hand.board.choose({ slab: { assembly: 'floor', level: 'L1' } })
    hand.tap([3, 2])
    // The façades of the ground floor end at 3.00 m, where the top of this floor is: it stops at their inside face.
    expect(sorted(hand.all('slab')[0]!.outline.points)).toEqual([[0, 0], [0, 4], [6, 0], [6, 4]])
  })

  test('the first floor of a storey without walls follows the façades under it, and the next one does not', () => {
    const hand = site(BOX)
    hand.board.setStorey('first')
    hand.board.setTool('slab')
    hand.board.choose({ slab: { assembly: 'floor', level: 'L1' } })
    hand.tap([3, 2])
    // The façades below end at 3.00 m, where the top of this floor is: it stays between them.
    expect(sorted(hand.all('slab')[0]!.outline.points)).toEqual([[0, 0], [0, 4], [6, 0], [6, 4]])
    hand.board.select([])
    hand.undo()
    hand.drag([0, 0], [3, 4])
    hand.board.select([])
    hand.tap([5, 2])
    hand.board.back()
    expect(hand.all('slab')).toHaveLength(1)
  })

  test('an outline inside the selected floor is a hole', () => {
    const hand = site([slabAt('floor', [[0, 0], [6, 0], [6, 4], [0, 4]])])
    hand.board.select(['floor'])
    hand.board.setTool('slab')
    hand.board.choose({ slab })
    hand.drag([1, 1], [3, 2])
    const holes = () => hand.element<Slab>('floor').holes
    expect(holes().map(({ points }) => sorted(points))).toEqual([[[1, 1], [1, 2], [3, 1], [3, 2]]])
    hand.drag([2, 1.5], [4, 3])
    expect(hand.hint()).toEqual({ text: 'Cette trémie en touche une autre.', isRefusal: true })
    expect(holes()).toHaveLength(1)
    expect(hand.steps()).toEqual(['Percer une trémie'])
  })

<<<<<<< ours
  test('an outline inside a floor that is already there is a hole too, without selecting this floor', () => {
    const hand = site([slabAt('floor', [[0, 0], [6, 0], [6, 4], [0, 4]])])
    hand.board.setTool('slab')
    hand.board.choose({ slab })
    hand.press([1, 1])
    hand.move([3, 2])
    expect(hand.hint()).toEqual({ text: 'Relâchez pour percer une trémie.', isRefusal: false })
    hand.release([3, 2])
    expect(hand.all('slab')).toHaveLength(1)
    expect(hand.element<Slab>('floor').holes.map(({ points }) => sorted(points))).toEqual([[[1, 1], [1, 2], [3, 1], [3, 2]]])
    // The hole can be filled again, and a floor at another height is another floor.
    hand.board.select([])
    hand.drag([1, 1], [3, 2])
    hand.board.select([])
    hand.board.choose({ slab: { assembly: 'floor', level: 'L1' } })
    hand.drag([4, 1], [5, 2])
    expect(hand.steps()).toEqual(['Percer une trémie', 'Tracer la dalle', 'Tracer la dalle'])
  })

  test('once another height is chosen, an outline inside the floor in hand is another floor: a split level', () => {
    const hand = site([slabAt('floor', [[0, 0], [6, 0], [6, 4], [0, 4]])])
    hand.board.select(['floor'])
    hand.board.setTool('slab')
    hand.board.choose({ slab })
    hand.drag([3, 0.2], [5.8, 3.8])
    hand.board.choose({ slab: { assembly: 'floor', level: 'L1' } })
    hand.drag([3, 0], [6, 4])
    expect(hand.steps()).toEqual(['Percer une trémie', 'Tracer la dalle'])
    expect(hand.all('slab').map(({ top, holes }) => [top.level, holes.length])).toEqual([['L0', 1], ['L1', 0]])
    // Another composition at the same height says nothing of what is drawn next: it still goes through this floor.
    hand.board.choose({ slab: { assembly: 'roof', level: 'L1' } })
    hand.drag([4, 1], [5, 2])
    expect(hand.steps().at(-1)).toBe('Percer une trémie')
  })

  test('a hole can be chosen, and taken away', () => {
    const hole = (x: number) => ({ points: [[x, 1], [x + 1, 1], [x + 1, 2], [x, 2]] })
    const hand = site([slabAt('floor', [[0, 0], [6, 0], [6, 4], [0, 4]]), { do: 'set', in: 'elements', id: 'floor', field: ['holes'], to: [hole(1), hole(4)] }])
    const holes = () => hand.element<Slab>('floor').holes
    for (const choose of [hand.tap, (at: Point) => hand.board.tap({ at, reach: 0.05, isFree: false, isStraight: false })]) {
      hand.tap([3, 3])
      expect(hand.board.state()).toMatchObject({ selected: ['floor'], hole: null })
      choose([4.5, 1.5])
      expect(hand.board.state()).toMatchObject({ selected: ['floor'], hole: 1 })
      expect(hand.hint().text).toBe("La trémie est choisie : « Supprimer » ne retire qu'elle.")
      expect(hand.board.remove()).toBeNull()
      expect(holes()).toEqual([hole(1)])
      expect(hand.steps()).toEqual(['Supprimer la trémie'])
      hand.undo()
      expect(holes()).toHaveLength(2)
      hand.board.select([])
    }
    // With nothing chosen in it, « Supprimer » is for the whole floor.
    hand.tap([3, 3])
    hand.board.remove()
    expect(hand.all('slab')).toEqual([])
  })

  test('what is said of the sides of a roof stays on them when a hole before them is filled', () => {
    const hole = (x: number) => ({ points: [[x, 1], [x + 1, 1], [x + 1, 2], [x, 2]] })
    const roof = {
      id: 'roof', type: 'roof', storey: 'ground', outline: { points: [[0, 0], [9, 0], [9, 4], [0, 4]] }, holes: [hole(1), hole(4), hole(7)], assembly: 'floor', top: { level: 'L1' },
      // The sides of the outline are 0 to 3, those of the holes 4 to 7, 8 to 11 and 12 to 15.
      slopes: { 0: given(30), 8: given(20), 13: given(10) }, sides: { 9: { overhang: given(0.1) }, 12: { overhang: given(0.2) } },
      openings: [{ id: 'sky', kind: 'window', side: 13, position: given(0.1), up: given(0.1), width: given(0.3), length: given(0.3) }],
    }
    const hand = site([{ do: 'add', to: 'elements', entry: roof }])
    hand.board.select(['roof'])
    hand.tap([4.5, 1.5])
    expect(hand.board.state().hole).toBe(1)
    expect(hand.board.remove()).toBeNull()
    expect(hand.element<Roof>('roof')).toMatchObject({ holes: [hole(1), hole(7)], openings: [{ id: 'sky', side: 9 }] })
    // What the filled hole had is gone with it, and the last hole is now counted from 8.
    expect(hand.element<Roof>('roof').slopes).toEqual({ 0: given(30), 9: given(10) })
    expect(hand.element<Roof>('roof').sides).toEqual({ 8: { overhang: given(0.2) } })
  })

  test('the hole of a footing is filled too', () => {
    const points = [[1, 1], [2, 1], [2, 2], [1, 2]]
    const hand = site([{ do: 'add', to: 'elements', entry: { id: 'base', type: 'footing', storey: 'ground', outline: { points: [[0, 0], [6, 0], [6, 4], [0, 4]] }, holes: [{ points }], top: { level: 'L0' }, depth: given(0.5) } }])
    hand.board.select(['base'])
    expect(hand.hint().text).toBe('Tirez pour déplacer, tirez un point, ou touchez un trou pour le choisir.')
    hand.tap([1.5, 1.5])
    expect(hand.hint().text).toBe('Le trou est choisi : « Supprimer » ne retire que lui.')
    hand.board.remove()
    expect(hand.element<Footing>('base').holes).toEqual([])
    expect(hand.steps()).toEqual(['Supprimer le trou'])
=======
  test('an outline drawn in a floor that is not selected is a hole too, and no floor ever lies in another one', () => {
    const hand = site([slabAt('floor', [[0, 0], [6, 0], [6, 4], [0, 4]])])
    hand.board.setTool('slab')
    hand.board.choose({ slab })
    expect(hand.hint()).toEqual({ text: 'Tracez une trémie dans la dalle, ou une autre dalle à côté.', isRefusal: false })
    hand.press([1, 1])
    hand.move([3, 2])
    expect(hand.hint()!.text).toBe('Relâchez pour percer une trémie.')
    hand.release([3, 2])
    expect(hand.all('slab')).toHaveLength(1)
    expect(hand.element<Slab>('floor').holes.map(({ points }) => sorted(points))).toEqual([[[1, 1], [1, 2], [3, 1], [3, 2]]])
    hand.board.select([])
    // The same floor once more, and a larger one around it.
    for (const [from, to] of [[[0, 0], [6, 4]], [[-1, -1], [7, 5]]] as const) {
      hand.drag([...from], [...to])
      expect(hand.hint()).toEqual({ text: 'Il y a déjà une dalle à cet endroit.', isRefusal: true })
    }
    expect(hand.steps()).toEqual(['Percer une trémie'])
  })

  test('a mezzanine over a floor is a floor of its own', () => {
    // The floor is 0.20 m thick under 0.00, and the other one under 3.00 m: they have nothing in common.
    const hand = site([slabAt('floor', [[0, 0], [6, 0], [6, 4], [0, 4]])])
    hand.board.setTool('slab')
    hand.board.choose({ slab: { assembly: 'floor', level: 'L1' } })
    hand.drag([1, 1], [3, 2])
    expect(hand.all('slab')).toHaveLength(2)
    expect(hand.element<Slab>('floor').holes).toEqual([])
  })

  test('with the Pencil, that says nothing before it touches, one learns that a touch between the walls is enough', () => {
    const hand = site(BOX)
    hand.board.setTool('slab')
    hand.board.choose({ slab })
    expect(hand.hint()!.text).toBe("Touchez l'intérieur du bâtiment pour suivre ses murs, ou glissez pour tracer un rectangle.")
    const bare = site()
    bare.board.setTool('slab')
    bare.board.choose({ slab })
    expect(bare.hint()!.text).toBe('Touchez le premier angle, ou glissez pour tracer un rectangle.')
>>>>>>> theirs
  })

  test('a roof has no slope that nobody gave', () => {
    const hand = site(BOX)
    hand.board.setTool('roof')
    hand.tap([3, 2])
    expect(hand.hint()).toEqual({ text: "Choisissez d'abord la composition et le niveau du toit.", isRefusal: true })
    hand.board.choose({ roof: { assembly: 'floor', level: 'L1' } })
    hand.tap([3, 2])
    expect(hand.all('roof')[0]).toMatchObject({ slopes: {}, top: { level: 'L1' } })
  })
})

describe('pillars, lifts and footings', () => {
  test('a pillar whose sides are given is placed by one touch, and another one is drawn', () => {
    const hand = site()
    hand.board.setTool('pillar')
    hand.board.choose({ pillar: { width: given(0.3), depth: given(0.2) } })
    hand.tap([2, 2])
    expect(sorted(hand.all('pillar')[0]!.outline.points)).toEqual([[1.85, 1.9], [1.85, 2.1], [2.15, 1.9], [2.15, 2.1]])
    hand.drag([4, 4], [4.5, 4.4])
    expect(sorted(hand.all('pillar')[1]!.outline.points)).toEqual([[4, 4], [4, 4.4], [4.5, 4], [4.5, 4.4]])
  })

  test('heights that nobody gave stay open', () => {
    const hand = site()
    hand.board.setTool('footing')
    hand.drag([0, 0], [5, 0.6])
    hand.board.setTool('lift')
    hand.drag([1, 2], [2.6, 3.8])
    expect(hand.all('footing')[0]).toMatchObject({ depth: unknown })
    expect(hand.all('lift')[0]).toMatchObject({ base: { level: 'L0' }, top: { level: 'L1', offset: unknown } })
  })
})

describe('stairs', () => {
  const stair: NonNullable<Choices['stair']> = { corners: 'steps', width: given(1), risers: given(17), thickness: given(0.15), from: { level: 'L0' }, to: { level: 'L1' } }

  test('are drawn by their centre line, with the risers and the going', () => {
    const hand = site()
    hand.board.setTool('stair')
    hand.tap([0, 0])
    expect(hand.hint()).toEqual({ text: "Choisissez d'abord le départ et l'arrivée de l'escalier.", isRefusal: true })
    hand.board.choose({ stair })
    hand.tap([0, 0])
    hand.hover([4.48, 0])
    // 3.00 m in 17 risers: 0.176 m. 17 risers have 16 treads: 4.48 / 16 = 0.28 m.
    expect(hand.hint().text).toMatch(/^17 contremarches de 0,176 m, giron de 0,28 m\./)
    hand.tap([4.48, 0], [4.48, 0])
    expect(hand.element<Stair>(hand.board.state().selected[0]!).path.points).toEqual([[0, 0], [4.48, 0]])
    expect(hand.steps()).toEqual(["Tracer l'escalier"])
  })

  test('stand with their side against the face of a wall', () => {
    const hand = site(BOX)
    hand.board.setTool('stair')
    hand.board.choose({ stair })
    // The stair is 1 m wide: its middle is 0.50 m from the inside face of the south wall, at y = 0.
    hand.tap([1, 0.53], [5, 0.47], [5, 0.47])
    const [drawn] = hand.all('stair')
    expect(drawn!.path.points).toEqual([[1, 0.5], [5, 0.5]])
    // Along the outer face of the east wall, at x = 6 + 0.30 m.
    hand.drag([6.84, 1], [6.77, 3])
    expect(hand.all('stair')[1]!.path.points).toEqual([[6.8, 1], [6.8, 3]])
    // Moved as a whole to the north wall, whose inside face is at y = 4: its middle stops at 4 − 0.50 = 3.50 m.
    hand.board.setTool('select')
    hand.board.select([drawn!.id])
    hand.drag([3, 0.5], [3.1, 3.47])
    expect(hand.element<Stair>(drawn!.id).path.points.map(([, y]) => y)).toEqual([3.5, 3.5])
  })

  test('without a number of risers are drawn, and the number stays open', () => {
    const hand = site()
    hand.board.setTool('stair')
    hand.board.choose({ stair: { ...stair, risers: unknown } })
    hand.drag([0, 0], [4, 0])
    expect(hand.all('stair')[0]).toMatchObject({ risers: unknown })
  })
})

describe('railings', () => {
  const start = () => {
    // A balcony of 1.50 m in front of the south façade, whose outside face is at y = −0.30.
    const hand = site([...BOX, slabAt('balcony', [[1, -1.8], [5, -1.8], [5, -0.3], [1, -0.3]])])
    hand.board.setTool('railing')
    hand.board.choose({ railing: { height: given(1.02), style: 'bars' } })
    return hand
  }

  test('follow the free edge that is touched', () => {
    const hand = start()
    hand.tap([2.3, -1.8])
    // A rail of 0.05 m stands just inside the edge: 1.80 − 0.025 = 1.775 m.
    expect(sorted(hand.element<Railing>(hand.board.state().selected[0]!).path.points)).toEqual([[1, -1.775], [5, -1.775]])
    hand.tap([5, -1])
    expect(hand.all('railing')).toHaveLength(2)
    // Along the façade there is nothing to hold: a touch there starts a line.
    hand.tap([2.3, -0.3])
    expect(hand.all('railing')).toHaveLength(2)
    expect(hand.board.state().isDrawing).toBe(true)
  })

  test('leave the way open where a stair starts or arrives', () => {
    const stair: Command = { do: 'add', to: 'elements', entry: {
      id: 'stair', type: 'stair', storey: 'ground', path: { points: [[3.5, -1.8], [3.5, -5]] }, width: given(1), risers: given(17), thickness: given(0.15), from: { level: 'L0' }, to: { level: 'L1' },
    } }
    const hand = site([slabAt('balcony', [[1, -1.8], [5, -1.8], [5, -0.3], [1, -0.3]]), stair])
    hand.board.setTool('railing')
    hand.board.choose({ railing: { height: given(1.02), style: 'bars' } })
    // The stair is 1 m wide around x = 3.50: what is left of the edge goes from 1 to 3 and from 4 to 5.
    for (const x of [2, 4.5]) hand.tap([x, -1.8])
    expect(hand.all('railing').map(({ path }) => sorted(path.points).map(([x]) => x))).toEqual([[1, 3], [4, 5]])
  })

  test('stand on the floor that they follow, half a level up too', () => {
    const raised = slabAt('raised', [[6, 0], [9, 0], [9, 4], [6, 4]])
    const hand = site([slabAt('floor', [[0, 0], [6, 0], [6, 4], [0, 4]]), { ...raised, entry: { ...(raised as { entry: { id: string } }).entry, top: { level: 'L0', offset: given(1.4) } } } as Command])
    hand.board.setTool('railing')
    hand.board.choose({ railing: { height: given(1.02), style: 'bars' } })
    hand.tap([3, 0])
    hand.tap([7.5, 0])
    expect(hand.all('railing').map(({ base }) => base)).toEqual([{ level: 'L0' }, { level: 'L0', offset: given(1.4) }])
  })

  test('are drawn point by point', () => {
    const hand = start()
    hand.tap([1, -1.8], [5, -1.8], [5, -0.3], [5, -0.3])
    expect(hand.all('railing')[0]).toMatchObject({ path: { points: [[1, -1.8], [5, -1.8], [5, -0.3]] }, height: given(1.02), base: { level: 'L0' } })
  })
})

describe('rooms', () => {
  test('need a closed place and a name', () => {
    const hand = site([...BOX, wallAt('open', [[10, 0], [12, 0]])])
    hand.board.setTool('room')
    hand.tap([3, 2])
    expect(hand.hint()).toEqual({ text: "Donnez d'abord un nom à la pièce.", isRefusal: true })
    hand.board.choose({ room: { name: 'Séjour', use: 'interior' } })
    hand.tap([11, 2])
    expect(hand.hint()).toEqual({ text: "Cet endroit n'est pas fermé par des murs. Les murs qui ne touchent rien sont entourés.", isRefusal: true })
    hand.tap([3, -0.1])
    expect(hand.hint()).toEqual({ text: 'Touchez un endroit libre, hors des murs.', isRefusal: true })
    hand.tap([3, 2])
    expect(hand.areas()).toEqual({ Séjour: 24 })
    expect(hand.steps()).toEqual(['Nommer la pièce « Séjour »'])
    hand.hover([1, 1])
    expect(hand.hint().text).toBe('Attention : la pièce « Séjour » est déjà dans cet espace, et sa surface sera comptée deux fois.')
  })

  test('a terrace is closed by the edge of its floor', () => {
    const hand = site([...BOX, roomAt('in', 'Séjour', [3, 2]), slabAt('balcony', [[1, -1.8], [5, -1.8], [5, -0.3], [1, -0.3]])])
    hand.board.setTool('room')
    hand.board.choose({ room: { name: 'Terrasse', use: 'terrace' } })
    hand.tap([3, -1])
    // 4 m by 1.50 m.
    expect(hand.areas()).toEqual({ Séjour: 24, Terrasse: 6 })
  })
})

describe('sections and furniture', () => {
  test('a section takes the next free letter, and looks to the left of its line', () => {
    const hand = site([{ do: 'add', to: 'sections', entry: { id: 'AA', name: 'Coupe AA', from: [0, 9], to: [6, 9] } }])
    hand.board.setTool('section')
    hand.tap([0, 1], [6, 1.02])
    hand.drag([1, 0], [1.01, 5])
    expect(Object.values(hand.session.project.sections).slice(1).map(({ name, from, to }) => [name, from, to])).toEqual([['Coupe BB', [0, 1], [6, 1]], ['Coupe CC', [1, 0], [1, 5]]])
    expect(hand.steps()).toEqual(['Tracer la coupe BB', 'Tracer la coupe CC'])
    hand.drag([0, 0], [0.3, 0])
    expect(hand.hint()).toEqual({ text: 'Cette coupe est trop courte.', isRefusal: true })
  })

  test('an item stands with its back against the wall that is near', () => {
    const hand = site(BOX)
    const depth = modelOf('sofa')!.size[1]
    hand.board.setTool('item')
    hand.tap([3, 2])
    expect(hand.hint()).toEqual({ text: "Choisissez d'abord un meuble.", isRefusal: true })
    hand.board.choose({ item: { model: 'sofa', rotation: 0 } })
    hand.tap([0.4, 2], [3, 0.3], [3, 2.01])
    const [west, south, alone] = hand.all('item') as [Item, Item, Item]
    // The inside faces are at x = 0 and y = 0. The back turns from +y to −x, then to −y.
    expect(west.rotation).toBe(90)
    expect(west.at[0]).toBeCloseTo(depth / 2, 6)
    expect(south.rotation).toBe(180)
    expect(south.at[1]).toBeCloseTo(depth / 2, 6)
    expect(alone).toMatchObject({ at: [3, 2.01], rotation: 0 })
  })
})

describe('the board', () => {
  test('tells once about each change, and keeps the same state in between', () => {
    const { board, tap } = site()
    let told = 0
    const stop = board.subscribe(() => told++)
    board.setTool('wall')
    expect(told).toBe(1)
    expect(board.state()).toBe(board.state())
    board.choose({ wall: { assembly: 'light', line: 'centre', external: false, base: { level: 'L0' }, top: { level: 'L1' } } })
    tap([0, 0])
    // Each touch is a press and a release, the one that draws a wall included.
    expect(told).toBe(4)
    tap([4, 0])
    expect(told).toBe(6)
    stop()
    tap([4, 3])
    expect(told).toBe(6)
  })

  test('offers again what the architect gave last on the storey', () => {
    const hand = site([...BOX, openingAt('window', 'south', 1, 1.2)])
    expect(hand.board.state().choices).toMatchObject({ wall: { assembly: 'facade', line: 'left', external: true }, opening: { kind: 'window', width: given(1.2), sill: given(0.9) }, slab: null })
    expect(site().board.state().choices).toMatchObject({ wall: null, slab: null, opening: { width: unknown, height: unknown, sill: unknown }, railing: { height: unknown }, footing: { depth: unknown } })
  })

  test('does nothing without a storey', () => {
    const { board, tap, walls } = site()
    board.setStorey(null)
    board.setTool('wall')
    tap([0, 0], [4, 0])
    expect(walls()).toEqual([])
    expect(board.state().hint).toEqual({ text: "Ajoutez d'abord un étage.", isRefusal: false })
  })

  test('a composition that is removed is no longer chosen', () => {
    const hand = site()
    hand.board.choose({ slab: { assembly: 'floor', level: 'L0' } })
    hand.session.run([{ do: 'remove', from: 'assemblies', id: 'floor' }], { author: 'architect', label: 'Supprimer' })
    hand.board.update(hand.session.project)
    expect(hand.board.state().choices.slab).toBeNull()
  })

  test('two fingers that touch while drawing do not select', () => {
    const hand = site(BOX)
    hand.board.setTool('wall')
    hand.tap([1, 1])
    hand.board.tap({ at: [3, -0.1], reach: 0.05 })
    expect(hand.board.state()).toMatchObject({ selected: [], isDrawing: true })
    expect(analyse(hand.session.project).warnings).toEqual([])
  })
})
