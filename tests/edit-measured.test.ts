import { describe, expect, test } from 'vitest'
import { analyse } from '../src/project'
import { FACADE, PARTITION, roomAt, site, wallAt } from './edit-hand'

/** Façades of 0.30 m drawn on their outside face: 6 m by 4 m outside, 5.40 m by 3.40 m inside. */
const OUTSIDE = { ...FACADE!, line: 'right' as const }
const HOUSE = [
  wallAt('south', [[0, 0], [6, 0]], OUTSIDE), wallAt('east', [[6, 0], [6, 4]], OUTSIDE),
  wallAt('north', [[6, 4], [0, 4]], OUTSIDE), wallAt('west', [[0, 4], [0, 0]], OUTSIDE),
]

/** The partitions are 0.10 m thick and drawn by their middle. */
const drawing = (...more: Parameters<typeof site>[0] & object) => {
  const hand = site([...HOUSE, ...more])
  hand.board.setTool('wall')
  hand.board.choose({ wall: PARTITION })
  return hand
}
const warnings = ({ session }: ReturnType<typeof site>) => analyse(session.project).warnings

describe('a length measured inside', () => {
  test.each([['on the face of the façade', 0.3], ['a little in front of it', 0.33], ['a little in its thickness', 0.27]])('counts from this face when the wall starts %s', (_, x) => {
    const hand = drawing()
    hand.tap([x, 2])
    hand.hover([2, 2])
    expect(hand.figure('length')).toBeCloseTo(1.7, 9)
    hand.board.type('length', 2)
    expect(hand.figure('length')).toBeCloseTo(2, 9)
    hand.board.finish()
    hand.board.setTool('select')
    hand.board.select([hand.all('wall')[4]!.id])
    expect(hand.figure('length')).toBeCloseTo(2, 9)
    // The wall ends at 0.30 + 2.00 m from the outside face.
    expect(hand.walls()[4]![1]).toEqual([2.3, 2])
  })

  test('goes from face to face, whether the hand or a figure gives it', () => {
    const [touched, typed] = [drawing(roomAt('kitchen', 'Cuisine', [3, 1]), roomAt('living', 'Séjour', [3, 3])), drawing(roomAt('kitchen', 'Cuisine', [3, 1]), roomAt('living', 'Séjour', [3, 3]))]
    touched.tap([0.3, 2])
    touched.hover([5.72, 2])
    expect(touched.figure('length')).toBeCloseTo(5.4, 9)
    touched.tap([5.72, 2], [5.72, 2])
    typed.tap([0.3, 2])
    typed.hover([3, 2])
    typed.board.type('length', 5.4)
    typed.board.finish()
    for (const hand of [touched, typed]) {
      // 5.40 m across, and from 0.30 to 1.95 m = 1.65 m deep on both sides: 8.91 m².
      expect(hand.areas()).toEqual({ Cuisine: 8.91, Séjour: 8.91 })
      expect(warnings(hand)).toEqual([])
      hand.board.setTool('select')
      hand.board.select([hand.all('wall')[4]!.id])
      expect(hand.figure('length')).toBeCloseTo(5.4, 9)
    }
  })

  test('that is a little short of the other side is said', () => {
    const hand = drawing()
    hand.tap([0.3, 2])
    hand.hover([3, 2])
    hand.board.type('length', 5.38)
    expect(hand.figure('length')).toBeCloseTo(5.38, 9)
    hand.board.finish()
    expect(hand.hint()).toEqual({ text: 'Le tracé ne se ferme pas exactement : il reste 2 cm.', isRefusal: true })
  })

  test('counts from the face of the partition where the next one starts', () => {
    const hand = drawing(wallAt('middle', [[0, 2], [6, 2]]), roomAt('bath', 'Bain', [1, 3]))
    hand.tap([2.5, 2.05])
    hand.hover([2.5, 3.72])
    // From 2.05 to 3.70 m.
    expect(hand.figure('length')).toBeCloseTo(1.65, 9)
    hand.tap([2.5, 3.72])
    // From 0.30 to 2.45 m = 2.15 m across: 2.15 × 1.65 = 3.5475 m².
    expect(hand.areas()).toEqual({ Bain: 3.5475 })
  })

  test('is measured along a slanted wall too', () => {
    const hand = drawing()
    hand.press([0.3, 1], { isFree: true })
    hand.release([0.3, 1], { isFree: true })
    hand.hover([3.3, 3], { isFree: true })
    hand.board.type('length', 2)
    hand.board.finish()
    hand.board.setTool('select')
    hand.board.select([hand.all('wall')[4]!.id])
    expect(hand.figure('length')).toBeCloseTo(2, 2)
  })

  test('says on which line of the wall it is measured', () => {
    const hand = drawing()
    const label = (line: 'left' | 'centre' | 'right') => {
      hand.board.choose({ wall: { ...PARTITION!, line } })
      hand.tap([1, 1])
      hand.hover([3, 1])
      const [entry] = hand.board.state().entries
      hand.board.finish()
      return entry!.label
    }
    expect([label('left'), label('centre'), label('right')]).toEqual(['Longueur sur la face gauche', 'Longueur au milieu du mur', 'Longueur sur la face droite'])
  })
})

describe('the length of a partition between two façades', () => {
  const chosen = () => {
    const hand = site([...HOUSE, wallAt('middle', [[0, 2], [6, 2]])])
    hand.board.select(['middle'])
    return hand
  }

  test('is the one that one sees, and becomes what is typed from the end that stays', () => {
    const hand = chosen()
    expect(hand.figure('length')).toBeCloseTo(5.4, 9)
    hand.board.type('length', 4.2)
    // 0.30 + 4.20 m.
    expect(hand.wall('middle').path.points).toEqual([[0, 2], [4.5, 2]])
    expect(hand.figure('length')).toBeCloseTo(4.2, 9)
    hand.undo()
    hand.board.type('length', 4.2, 'end')
    expect(hand.wall('middle').path.points).toEqual([[1.5, 2], [6, 2]])
    expect(hand.figure('length')).toBeCloseTo(4.2, 9)
  })

  test('cannot go into the wall that stops it', () => {
    const hand = chosen()
    expect(hand.board.type('length', 5.5)).toBe("Ce mur s'arrête contre un autre mur. Déplacez cet autre mur pour l'allonger.")
    expect(hand.wall('middle').path.points).toEqual([[0, 2], [6, 2]])
  })

  test('is right while the hand pulls one end away, or the façade with it', () => {
    const hand = chosen()
    hand.press([6, 2])
    hand.move([4, 2])
    // From the face of the west façade: 4.00 - 0.30 m.
    expect(hand.measures()[0]).toBeCloseTo(3.7, 9)
    hand.release([4, 2])
    hand.undo()
    hand.board.select(['east'])
    hand.press([5.85, 1])
    hand.move([6.85, 1])
    expect(hand.measures().some((one) => Math.abs(one - 6.4) < 1e-6)).toBe(true)
  })
})

describe('a storey drawn with inside walls only', () => {
  const flat = [
    wallAt('w0', [[0, 0], [5, 0]]), wallAt('w1', [[5, 0], [5, 4]]), wallAt('w2', [[5, 4], [0, 4]]), wallAt('w3', [[0, 4], [0, 0]]), wallAt('w4', [[2, 0], [2, 4]]),
  ]
  const warned = (...more: typeof flat) => warnings(site([...flat, ...more])).filter(({ id }) => id === 'no-facade:ground')

  test('says that its plans have no outside dimensions, and shows the walls around it', () => {
    const [warning] = warned(roomAt('room', 'Chambre', [1, 2]))
    expect(warning?.text).toBe("Aucun mur de l'étage « RDC » n'est extérieur : ses plans n'ont ni cotes extérieures ni façades.")
    // The four around, without the partition at x = 2.
    expect([...warning!.concerns].sort()).toEqual(['w0', 'w1', 'w2', 'w3'])
  })

  test('says nothing before there is a room, nor once one wall is external', () => {
    expect(warned()).toEqual([])
    expect(warned(roomAt('room', 'Chambre', [1, 2]), { do: 'set', in: 'elements', id: 'w0', field: ['external'], to: true })).toEqual([])
  })
})
