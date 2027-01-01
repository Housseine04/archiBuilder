import { describe, expect, test } from 'vitest'
import type { Roof, RoofDormer, RoofWindow } from '../src/core/types'
import type { Choices } from '../src/edit/types'
import { BOX, given, site, unknown } from './edit-hand'

/** The long sides, 10.00 m, are 0 and 2; the short ones, 6.00 m, are 1 and 3. Nothing is known of a slope before somebody gives it. */
const drawRoof = (more: Partial<NonNullable<Choices['roof']>> = {}) => {
  const hand = site()
  hand.board.setTool('roof')
  hand.board.choose({ roof: { assembly: 'floor', level: 'L1', ...more } })
  hand.drag([0, 0], [10, 6])
  return { ...hand, roof: () => hand.all('roof')[0]!, steps: () => hand.steps().slice(1) }
}
/** At 60°, 1.00 m in plan is 2.00 m up the slope. */
const steep = (draws: NonNullable<Choices['roof']>['draws']) => drawRoof({ form: 'two', slope: given(60), draws })
const slopedSides = ({ slopes }: Roof) => Object.keys(slopes).map(Number)
const valuesOf = (one: object) => Object.fromEntries(Object.entries(one).map(([field, param]) => [field, (param as { value?: number } | null)?.value]))

describe('a new roof', () => {
  test.each([['flat', []], ['one', [0]], ['two', [0, 2]], ['all', [0, 1, 2, 3]]] as const)('%s: its sides have a slope that nobody gave yet', (form, sides) => {
    const { roof } = drawRoof({ form })
    expect(slopedSides(roof())).toEqual(sides)
    for (const slope of Object.values(roof().slopes)) expect(slope).toEqual(unknown)
  })

  test('shows its slopes and its ridge before the hand lets go', () => {
    const hand = site()
    hand.board.setTool('roof')
    hand.board.choose({ roof: { assembly: 'floor', level: 'L1', form: 'two', slope: given(40) } })
    hand.press([0, 0])
    hand.move([10, 6])
    const lines = hand.board.state().overlay.flatMap((one) => (one.kind === 'line' ? [one.points] : []))
    // The ridge is in the middle of 6.00 m.
    expect(lines.some((points) => points.length === 2 && points.every(([, y]) => Math.abs(y - 3) < 1e-6))).toBe(true)
    expect(hand.all('roof')).toEqual([])
  })

  test('around the façades that carry it: a flat one between them, a pitched one over them', () => {
    const cornerOf = (form: 'flat' | 'two') => {
      const hand = site(BOX)
      hand.board.setTool('roof')
      hand.board.choose({ roof: { assembly: 'floor', level: 'L1', form } })
      hand.tap([3, 2])
      return hand.all('roof')[0]!.outline.points.reduce((a, b) => (a[0] + a[1] < b[0] + b[1] ? a : b))
    }
    // The façades are 0.30 m thick around 6 by 4 m, and end at 3.00 m, where the roof is.
    expect(cornerOf('flat')).toEqual([0, 0])
    expect(cornerOf('two')).toEqual([-0.3, -0.3])
  })

  test('takes the slope that is typed for all its sides, in one step, and offers it again', () => {
    const { board, roof, steps, figure } = drawRoof({ form: 'two' })
    expect(figure('slope')).toBeNull()
    expect(board.type('slope', 42)).toBeNull()
    expect(roof().slopes).toEqual({ 0: given(42), 2: given(42) })
    expect(steps()).toEqual(['Changer la pente'])
    expect(board.state().choices.roof!.slope).toEqual(given(42))
  })

  test('keeps its slope when the one that is typed is refused', () => {
    const { board, roof } = drawRoof({ form: 'two', slope: given(30) })
    expect(board.type('slope', 95)).not.toBeNull()
    expect(roof().slopes[0]).toEqual(given(30))
    expect(board.state().choices.roof!.slope).toEqual(given(30))
  })
})

describe('the sides of a roof', () => {
  test('a first touch chooses a side, a second one gives it a slope or makes it a gable', () => {
    const { board, tap, roof, steps, undo, hint } = drawRoof({ form: 'two', slope: given(40) })
    tap([10, 3])
    expect(steps()).toEqual([])
    expect(hint().text).toContain('donner une pente')
    tap([10, 3])
    expect(slopedSides(roof())).toEqual([0, 1, 2])
    expect(roof().slopes[1]).toEqual(given(40))
    tap([5, 0], [5, 0])
    expect(slopedSides(roof())).toEqual([1, 2])
    expect(steps()).toEqual(['Donner une pente', 'Faire un pignon'])
    undo()
    expect(slopedSides(roof())).toEqual([0, 1, 2])
    board.back()
    expect(board.state().tool).toBe('roof')
  })

  test('have their own slope and overhang, or the same one all around', () => {
    const { board, tap, roof } = drawRoof({ form: 'two', slope: given(40) })
    board.type('overhang', 0.5)
    expect(Object.values(roof().sides!)).toEqual(Array(4).fill({ overhang: given(0.5) }))
    tap([5, 6])
    board.type('slope', 50)
    board.type('overhang', 0)
    expect(roof().slopes).toEqual({ 0: given(40), 2: given(50) })
    expect(roof().sides).toMatchObject({ 0: { overhang: given(0.5) }, 2: {} })
    expect(roof().sides![2]).toEqual({})
  })
})

describe('what is placed in a slope', () => {
  test('a roof window has the size that the hand draws, measured up the slope', () => {
    const { board, drag, roof, steps, undo } = steep('window')
    drag([2, 0.5], [3.2, 1.25])
    const [window] = roof().openings as RoofWindow[]
    // 0.50 m from the edge in plan is 1.00 m up the slope, and 0.75 m is 1.50 m.
    expect(window).toMatchObject({ kind: 'window', side: 0, position: given(2), up: given(1), width: given(1.2), length: given(1.5) })
    expect(steps()).toEqual(['Placer la fenêtre de toit'])
    board.type('length', 1.4)
    expect(valuesOf((roof().openings as RoofWindow[])[0]!)).toMatchObject({ length: 1.4 })
    undo()
    undo()
    expect(roof().openings ?? []).toEqual([])
  })

  test('on the other side, distances go from the first point of that side', () => {
    const { drag, roof } = steep('window')
    // That side goes from x = 10 to x = 0.
    drag([7, 5.5], [6, 5])
    expect(roof().openings![0]).toMatchObject({ side: 2, position: given(3), up: given(1), width: given(1) })
  })

  test('a touch places the last one again, around the hand', () => {
    const { drag, tap, roof } = steep('window')
    drag([2, 0.5], [3, 1])
    tap([6, 1.25])
    // 1.00 m wide and 1.00 m long around 6.00 m and 2.50 m up the slope.
    expect(roof().openings![1]).toMatchObject({ position: given(5.5), up: given(2), width: given(1), length: given(1) })
  })

  test('a window that leaves its slope is not kept, and the board says why', () => {
    const { press, move, release, roof, board } = steep('window')
    press([2, 2])
    move([3, 4])
    expect(board.state().hint).toMatchObject({ isRefusal: true })
    release([3, 4])
    expect(roof().openings).toBeUndefined()
    expect(board.state().hint!.text).toMatch(/versant/)
  })

  test('nothing is placed in a slope that is not known', () => {
    const { drag, roof, hint } = drawRoof({ form: 'two', draws: 'window' })
    drag([2, 0.5], [3, 1])
    expect(roof().openings).toBeUndefined()
    expect(hint()).toMatchObject({ isRefusal: true, text: 'Il manque la pente du côté 1 et la pente du côté 3.' })
  })

  test('nor in a roof whose thickness is not known: the slope is there, so the board names the thickness', () => {
    const { board, session, drag, hint } = drawRoof({ form: 'two', slope: given(60), draws: 'dormer' })
    session.run([{ do: 'set', in: 'assemblies', id: 'floor', field: ['layers', 0, 'thickness'], to: unknown }], { author: 'architect', label: 'Épaisseur' })
    board.update(session.project)
    drag([4, 0.5], [6, 1])
    expect(hint()).toMatchObject({ isRefusal: true, text: expect.stringMatching(/^Il manque l'épaisseur de la couche/) })
  })

  test('a dormer has the width that is drawn: its height and its walls are still to be given', () => {
    const { board, drag, roof, figure } = steep('dormer')
    drag([4, 0.5], [6, 1])
    expect(roof().openings![0]).toMatchObject({ kind: 'dormer', position: given(4), up: given(1), width: given(2), height: unknown, walls: unknown, slopes: {} })
    expect(figure('height')).toBeNull()
    board.type('height', 1.5)
    board.type('walls', 0.2)
    expect(valuesOf(roof().openings![0] as RoofDormer)).toMatchObject({ height: 1.5, walls: 0.2 })
  })

  test('slides in its slope under the hand, and is shown there before it is let go', () => {
    const { press, move, release, roof, drag, steps, measures } = steep('window')
    drag([2, 0.5], [3, 1])
    press([2.5, 0.75])
    move([4.5, 1])
    // 2.00 m along, and 0.25 m in plan: 0.50 m up the slope.
    expect(measures()).toEqual(expect.arrayContaining([4, 1.5]))
    expect(roof().openings![0]).toMatchObject({ position: given(2), up: given(1) })
    release([4.5, 1])
    expect(roof().openings![0]).toMatchObject({ position: given(4), up: given(1.5), width: given(1) })
    expect(steps().at(-1)).toBe('Déplacer la fenêtre de toit')
  })
})

test('a hole is still drawn inside a roof, and another roof beside it', () => {
  const { drag, all, roof } = drawRoof({ form: 'all', slope: given(30) })
  drag([4, 2], [6, 4])
  expect(roof().holes).toHaveLength(1)
  drag([12, 0], [15, 3])
  expect(all('roof')).toHaveLength(2)
})
