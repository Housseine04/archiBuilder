import { afterEach, describe, expect, test, vi } from 'vitest'
import { building } from './core-sample'
import { createDesk, note, sheetOf } from './croquis-table'

const house = building(1)
/** One fact of the app and one note of the architect, 40 mm wide, around [100, 60] and [100, 100]. Both speak of a place at [60, 40]. */
const start = () => {
  const desk = createDesk(house, sheetOf([note('angle.height', 'fact'), note('mine', 'text', [100, 100])]))
  desk.session.run([{ do: 'settings', field: ['croquis'], to: { notes: { mine: { croquis: 'angle', on: { element: 'door0' }, text: 'Un seuil couvert' } } } }], { author: 'architect', label: 'Départ' })
  return desk
}

afterEach(() => vi.unstubAllGlobals())

describe('a note under the hand', () => {
  test('follows the Pencil, and is kept where it is let go, in one step', () => {
    const desk = start()
    const pen = desk.pen().down([100, 60]).move([110, 65]).move([130, 90])
    // Seen before the hand lets go, and nothing is written in the project yet.
    expect(desk.state().carried).toEqual({ id: 'angle.height', by: [30, 30] })
    expect(desk.facts()).toEqual({})
    pen.up()
    // The middle goes from [100, 60] to [130, 90], and the note speaks of [60, 40]: 70 mm to the right, 50 mm up.
    expect(desk.facts()).toEqual({ 'angle.height': { away: [70, 50] } })
    expect(desk.steps()).toEqual(['Départ', 'Déplacer une note'])
    // It waits there for the croquis that shows it there.
    expect(desk.state().carried).not.toBeNull()
    desk.bench.show(sheetOf([]))
    expect(desk.state().carried).toBeNull()
  })

  test('a touch without movement only chooses it', () => {
    const desk = start()
    desk.pen().tap([100, 100])
    expect(desk.state().chosen).toBe('mine')
    expect(desk.steps()).toEqual(['Départ'])
    desk.pen().tap([200, 200])
    expect(desk.state().chosen).toBeNull()
  })

  test('a finger slides the sheet, and moves a note only once it is chosen', () => {
    const desk = start()
    desk.table.zoom(2)
    desk.draw()
    // Twice as large around the middle of the window, at [440, 317]: the corner goes from 20 to 440 - 2 × 420 = -400, and to 317 - 2 × 297 = -277.
    expect(desk.view()).toEqual([-400, -277, 4])
    // The note at [100, 100] is now at -400 + 4 × 110 = 40 px and -277 + 4 × 187 = 471 px, where [0, 61.5] was before.
    desk.finger().down([0, 61.5]).move([5, 61.5]).move([25, 61.5])
    // The first movement says that it is no touch. Then 20 mm of the first view are 40 px.
    expect(desk.view()).toEqual([-360, -277, 4])
    expect(desk.state().carried).toBeNull()
    expect(desk.steps()).toEqual(['Départ'])
  })

  test('chosen, it follows the finger', () => {
    const desk = start()
    desk.finger().tap([100, 100])
    expect(desk.state().chosen).toBe('mine')
    desk.wait(1000)
    desk.finger().down([100, 100]).move([100, 110]).move([90, 120]).up()
    // [90, 120] from [60, 40].
    expect(desk.notes().mine!.away).toEqual([30, 80])
  })

  test('a second finger lets it go back: this was the beginning of a pinch', () => {
    const desk = start()
    desk.finger().tap([100, 100])
    desk.wait(1000)
    desk.finger(1).down([100, 100]).move([120, 120])
    expect(desk.state().carried).not.toBeNull()
    desk.finger(2).down([200, 200])
    expect(desk.state().carried).toBeNull()
    expect(desk.steps()).toEqual(['Départ'])
  })

  test('the mouse slides the sheet where there is no note', () => {
    const desk = start()
    desk.table.zoom(2)
    desk.draw()
    const [x] = desk.view()
    desk.mouse().down([200, 200]).move([210, 200]).up()
    expect(desk.view()[0]! - x!).toBeCloseTo(20, 6)
  })

  test('a note that is refused goes back, and says why', () => {
    const desk = createDesk(house, sheetOf([note('no good id!', 'fact')]))
    desk.pen().down([100, 60]).move([130, 90]).up()
    expect(desk.state().carried).toBeNull()
    expect(desk.state().refusal).toBeTruthy()
  })
})

describe('a new note', () => {
  test('typed, hangs on what the Pencil touches', () => {
    const desk = start()
    desk.bench.aim({ step: 'aim', for: 'typed' })
    // 4 mm from the door, 26 mm from the window.
    desk.pen().hover([62, 44])
    expect(desk.state().aimed?.on.element).toBe('door0')
    desk.pen().tap([62, 44])
    expect(desk.state().doing).toMatchObject({ step: 'type', on: { element: 'door0' } })
    desk.bench.type('  La porte du jardin ')
    const added = Object.entries(desk.notes()).find(([id]) => id !== 'mine')!
    expect(added[1]).toEqual({ croquis: 'angle', on: { element: 'door0', at: [4, 3, 1] }, text: 'La porte du jardin' })
    expect(desk.state()).toMatchObject({ doing: { step: 'look' }, chosen: added[0] })
    expect(desk.steps()).toEqual(['Départ', 'Ajouter une note'])
  })

  test('far from the building nothing is taken', () => {
    const desk = start()
    desk.bench.aim({ step: 'aim', for: 'typed' })
    desk.pen().tap([200, 200])
    desk.finger().tap([200, 200])
    expect(desk.state().doing.step).toBe('aim')
  })

  test('written with the Pencil, keeps its lines and their pressure', () => {
    const desk = start()
    desk.bench.aim({ step: 'aim', for: 'written' })
    desk.finger().tap([90, 41])
    expect(desk.state().doing).toMatchObject({ step: 'write', from: [90, 40] })
    desk.wait(1000)
    desk.pen().down([100, 80], 0.2).move([110, 90], 0.6).move([120, 80], 0.9).up()
    desk.pen().down([150, 80]).move([160, 80]).up()
    desk.bench.takeBack()
    expect(desk.state().strokes).toHaveLength(1)
    desk.bench.finish()
    const added = Object.entries(desk.notes()).find(([id]) => id !== 'mine')![1]
    // From 100 to 120 and from 80 to 90: the middle is at [110, 85], 20 mm to the right and 45 mm above the window.
    expect(added.away).toEqual([20, 45])
    expect(added.strokes).toEqual([[[-10, -5, 0.2], [0, 5, 0.6], [10, -5, 0.9]]])
    expect(desk.steps()).toEqual(['Départ', 'Ajouter une note'])
  })

  test('the palm beside the Pencil moves nothing while it writes', () => {
    const desk = start()
    desk.table.zoom(2)
    desk.draw()
    desk.bench.aim({ step: 'aim', for: 'written' })
    desk.bench.about(null)
    const before = desk.view()
    const pen = desk.pen().down([100, 100])
    desk.finger(3).down([140, 60]).move([150, 50])
    pen.move([104, 104]).up()
    expect(desk.view()).toEqual(before)
    expect(desk.state().strokes).toHaveLength(1)
  })

  test('given up, leaves nothing', () => {
    const desk = start()
    desk.bench.aim({ step: 'aim', for: 'written' })
    desk.bench.about(null)
    desk.pen().down([100, 100]).move([110, 100]).up()
    desk.bench.cancel()
    expect(desk.state()).toMatchObject({ doing: { step: 'look' }, strokes: [] })
    expect(desk.steps()).toEqual(['Départ'])
  })

  test('put aside, hangs on something else', () => {
    const desk = start()
    desk.bench.aim({ step: 'aim', for: 'hung', id: 'mine' })
    desk.pen().tap([88, 42])
    expect(desk.notes().mine).toEqual({ croquis: 'angle', on: { element: 'window0', at: [2, 0, 1.5] }, text: 'Un seuil couvert' })
  })
})
