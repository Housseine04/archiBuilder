import { describe, expect, test } from 'vitest'
import { analyse, type Command, type Limit, type Opening, type Path, type Point, type Railing } from '../src/project'
import { BOX, given, openingAt, site, wallAt, type Site } from './edit-hand'

/** A wall, a railing or a limit that is already there is bent by the round handle of each of its sides, or by a typed radius. */

const near = ([x, y]: Point): Point => [Math.round(x * 1e3) / 1e3 + 0, Math.round(y * 1e3) / 1e3 + 0]
const rounded = ({ points, bulges = {} }: Path) => ({
  points: points.map(near),
  bulges: Object.fromEntries(Object.entries(bulges).map(([i, bulge]) => [i, Math.round(bulge * 1e4) / 1e4])),
})
const railingAt = (id: string, points: Point[]): Command =>
  ({ do: 'add', to: 'elements', entry: { id, type: 'railing', storey: 'ground', path: { points }, base: { level: 'L0' }, height: given(1), style: 'bars' } })
const limitAt = (id: string, points: Point[]): Command => ({ do: 'add', to: 'elements', entry: { id, type: 'limit', storey: 'ground', path: { points } } })
const bends = (hand: Site) => hand.board.state().overlay.flatMap((one) => (one.kind === 'handle' && one.shape === 'bend' ? [near(one.at)] : []))
const labels = (hand: Site) => hand.board.state().entries.map(({ label }) => label)

describe('a wall that was drawn before', () => {
  /** A partition of 10 cm, 6 m along x. Its length is written above it: its round handle is 60 cm under its lower face. */
  function partition(more: Command[] = []) {
    const hand = site([wallAt('wall', [[0, 0], [6, 0]]), ...more])
    hand.board.select(['wall'])
    return hand
  }
  const path = (hand: Site) => rounded(hand.wall('wall').path)

  test('shows a round handle beside its middle, and still goes aside by its middle', () => {
    const hand = partition()
    expect(bends(hand)).toEqual([[3, -0.65]])
    expect(hand.hint().text).toContain('la poignée ronde pour le courber')
    // From far away the two handles are both under the hand: the nearest one is taken.
    hand.drag([3, 0], [3, 1], { reach: 0.8 })
    expect(hand.wall('wall').path).toEqual({ points: [[0, 1], [6, 1]] })
    hand.drag([3, 0.35], [3, -1.15], { reach: 0.8 })
    expect(path(hand)).toEqual({ points: [[0, 1], [6, 1]], bulges: { 0: -0.5 } })
  })

  test('is bent by that handle: its ends stay, and the radius is shown while the hand moves', () => {
    const hand = partition()
    hand.press([3, -0.65])
    hand.move([3, -1.4])
    hand.move([3, -2.15])
    // The middle goes down by 1.50 m: (3² + 1.5²) / (2 × 1.5) = 3.75 m.
    expect(hand.figure('radius')).toBeCloseTo(3.75, 6)
    expect(hand.hint().text).toBe('Relâchez pour garder cette courbe, ou tapez son rayon exact.')
    expect(hand.board.state().overlay.some(({ kind }) => kind === 'ghost')).toBe(true)
    expect(hand.steps()).toEqual([])
    hand.release([3, -2.15])
    expect(path(hand)).toEqual({ points: [[0, 0], [6, 0]], bulges: { 0: -0.5 } })
    expect(hand.steps()).toEqual(['Courber le mur'])
    expect(bends(hand)).toEqual([[3, -2.15]])
    // What is written between its two ends is no longer its length.
    expect(labels(hand)).toEqual(['Corde', 'Rayon'])
  })

  test('comes back straight with « Annuler », and when the handle is brought back', () => {
    const hand = partition()
    hand.drag([3, -0.65], [3, -2.15])
    hand.undo()
    expect(hand.wall('wall').path).toEqual({ points: [[0, 0], [6, 0]] })
    expect(labels(hand)).toEqual(['Longueur du mur'])
    hand.redo()
    hand.press([3, -2.15])
    hand.move([3, -1])
    hand.move([3, -0.67])
    expect(hand.hint().text).toBe('Relâchez pour garder le mur droit.')
    hand.release([3, -0.67])
    expect(hand.wall('wall').path).toEqual({ points: [[0, 0], [6, 0]] })
  })

  test('takes a typed radius once it is bent, on the side where it is', () => {
    const hand = partition()
    expect(hand.figure('radius')).toBeUndefined()
    hand.drag([3, -0.65], [3, -2.15])
    expect(hand.figure('radius')).toBeCloseTo(3.75, 6)
    expect(hand.board.type('radius', 5)).toBeNull()
    // With a radius of 5 m over a chord of 6 m, the middle is 5 − 4 = 1 m aside.
    expect(path(hand)).toEqual({ points: [[0, 0], [6, 0]], bulges: { 0: -0.3333 } })
    expect(hand.steps()).toEqual(['Courber le mur', 'Courber le mur'])
    expect(hand.board.type('radius', 2)).toBe('Le rayon doit faire au moins la moitié de la distance entre les deux bouts : 3,00 m.')
    hand.undo()
    expect(hand.figure('radius')).toBeCloseTo(3.75, 6)
  })

  test('takes a typed radius while the hand still holds it', () => {
    const hand = partition()
    hand.press([3, -0.65])
    hand.move([3, -1.4])
    hand.move([3, -1.95])
    expect(hand.board.type('radius', 3)).toBeNull()
    expect(path(hand)).toEqual({ points: [[0, 0], [6, 0]], bulges: { 0: -1 } })
    expect(hand.steps()).toEqual(['Courber le mur'])
  })

  test('keeps its openings as far from its start', () => {
    const hand = partition([openingAt('window', 'wall', 1, 1.2)])
    hand.drag([3, -0.65], [3, -2.15])
    expect(hand.element<Opening>('window').position).toEqual(given(1))
    expect(analyse(hand.session.project).warnings).toEqual([])
  })

  test('is not made straight again when an opening would no longer fit: the reason is said', () => {
    // Bent, the wall is 6.95 m long: a window can end 6.80 m from its start.
    const hand = partition()
    hand.drag([3, -0.65], [3, -2.15])
    expect(hand.session.run([openingAt('window', 'wall', 5.6, 1.2)], { author: 'architect', label: 'Fenêtre' }).ok).toBe(true)
    hand.board.update(hand.session.project)
    hand.board.select(['wall'])
    hand.press([3, -2.15])
    hand.move([3, -1])
    hand.move([3, -0.65])
    expect(hand.hint()).toEqual({ text: 'Cette fenêtre dépasse la fin du mur.', isRefusal: true })
    hand.release([3, -0.65])
    expect(hand.hint().isRefusal).toBe(true)
    expect(path(hand).bulges).toEqual({ 0: -0.5 })
    expect(hand.board.type('radius', 40)).toBe('Cette fenêtre dépasse la fin du mur.')
    expect(hand.steps()).toEqual(['Courber le mur', 'Fenêtre'])
  })

  test('takes along the walls that stop against it', () => {
    // A façade of 30 cm from (6, 4) to (0, 4), drawn by its inside face, and a partition that comes to that face.
    const hand = site([...BOX, wallAt('middle', [[3, 0], [3, 4]])])
    hand.board.select(['north'])
    // Its length is written outside, above it: the handle is inside.
    expect(bends(hand)).toEqual([[3, 3.4]])
    hand.drag([3, 3.4], [3, 4.9])
    expect(rounded(hand.wall('north').path)).toEqual({ points: [[6, 4], [0, 4]], bulges: { 0: -0.5 } })
    expect(hand.wall('middle').path.points).toEqual([[3, 0], [3, 5.5]])
    expect(analyse(hand.session.project).warnings).toEqual([])
    hand.undo()
    expect(hand.wall('middle').path.points).toEqual([[3, 0], [3, 4]])
    expect(hand.wall('north').path).toEqual({ points: [[6, 4], [0, 4]] })
  })

  test('holds where the curve goes on from the wall that meets its end', () => {
    // From (0, 0) to (2, 2) after a wall that arrives along x: a quarter of a circle of 2 m around (0, 2) goes on from it.
    const hand = site([wallAt('before', [[-3, 0], [0, 0]]), wallAt('wall', [[0, 0], [2, 2]])])
    hand.board.select(['wall'])
    const [[x, y]] = bends(hand) as [Point]
    // The middle of that quarter, seen from the middle of the wall at (1, 1).
    const [dx, dy] = [2 * Math.sin(Math.PI / 4) - 1, 1 - 2 * Math.cos(Math.PI / 4)]
    hand.press([x, y])
    hand.move([x + dx / 2, y + dy / 2])
    hand.move([x + dx + 0.01, y + dy])
    expect(hand.hint().text).toBe('Relâchez : la courbe prolonge ce qui la touche.')
    hand.release([x + dx + 0.01, y + dy])
    expect(hand.figure('radius')).toBeCloseTo(2, 6)
  })

  test('has one handle and one radius for each of its sides', () => {
    const hand = site([wallAt('wall', [[0, 0], [6, 0], [6, 4]])])
    hand.board.select(['wall'])
    expect(bends(hand)).toEqual([[3, -0.65], [6.65, 2]])
    hand.drag([6.65, 2], [7.65, 2])
    expect(path(hand)).toEqual({ points: [[0, 0], [6, 0], [6, 4]], bulges: { 1: -0.5 } })
    // The middle goes out by 1 m over a chord of 4 m: (2² + 1²) / 2 = 2.50 m.
    expect(labels(hand)).toEqual(['Côté 1', 'Côté 2', 'Rayon 2'])
    expect(hand.figure('radius-1')).toBeCloseTo(2.5, 6)
    expect(hand.board.type('radius-1', 2)).toBeNull()
    expect(path(hand).bulges).toEqual({ 1: -1 })
  })
})

describe.each([
  ['a railing', railingAt, 'Courber le garde-corps'],
  ['a limit', limitAt, 'Courber la limite de pièce'],
])('%s that was drawn before', (_, lineAt, label) => {
  const path = (hand: Site) => rounded(hand.element<Railing | Limit>('line').path)

  test('is bent by the middle of its side, takes a typed radius, and comes back with « Annuler »', () => {
    const hand = site([lineAt('line', [[0, 0], [6, 0]])])
    hand.board.select(['line'])
    expect(bends(hand)).toEqual([[3, 0]])
    expect(hand.hint().text).toContain("le milieu d'un côté pour le courber")
    hand.press([3, 0])
    hand.move([3, 0.8])
    hand.move([3, 1.5])
    expect(hand.figure('radius')).toBeCloseTo(3.75, 6)
    hand.release([3, 1.5])
    expect(path(hand)).toEqual({ points: [[0, 0], [6, 0]], bulges: { 0: 0.5 } })
    expect(bends(hand)).toEqual([[3, 1.5]])
    expect(labels(hand)).toEqual(['Corde', 'Rayon'])
    expect(hand.board.type('radius', 3)).toBeNull()
    expect(path(hand)).toEqual({ points: [[0, 0], [6, 0]], bulges: { 0: 1 } })
    expect(hand.board.type('radius', 1)).toMatch(/^Le rayon doit faire au moins/)
    expect(hand.steps()).toEqual([label, label])
    hand.undo()
    hand.undo()
    expect(hand.element<Railing | Limit>('line').path).toEqual({ points: [[0, 0], [6, 0]] })
  })

  test('keeps its points where they are, and each side has its own handle', () => {
    const hand = site([lineAt('line', [[0, 0], [6, 0], [6, 4]])])
    hand.board.select(['line'])
    expect(bends(hand)).toEqual([[3, 0], [6, 2]])
    hand.drag([6, 2], [7, 2])
    expect(path(hand)).toEqual({ points: [[0, 0], [6, 0], [6, 4]], bulges: { 1: -0.5 } })
    // A point is still taken before the middle of a side.
    hand.drag([6, 0], [6, -1])
    expect(path(hand).points).toEqual([[0, 0], [6, -1], [6, 4]])
    // Elsewhere on its line, the whole of it moves.
    hand.drag([1, -1 / 6], [1, 1 - 1 / 6])
    expect(path(hand).points).toEqual([[0, 1], [6, 0], [6, 5]])
  })
})
