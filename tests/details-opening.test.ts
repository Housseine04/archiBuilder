import { describe, expect, test } from 'vitest'
import { addJambs, addLedge, addPart, followLevel, placePart, removePart, squareJamb, toEqual, toUnequal, without } from '../src/app/details/opening-commands'
import { jambLine, sideOfJamb, turnedAngle } from '../src/app/details/jambs'
import { openingPicture, pulledTo, withPulled } from '../src/app/details/opening-picture'
import { frameOf, spread } from '../src/app/details/sketch'
import { dressPart } from '../src/app/details/finish-select'
import type { Command, Opening, Project } from '../src/core'
import { questions } from '../src/core'
import { wallShape } from '../src/plan'
import { add, after, given, refusal, unknown } from './core-sample'
import { at, house, shell, wall } from './levels-house'

/** A window in the south wall, 1,80 m wide, 1,35 m tall and 0,90 m above the floor, with its first jamb 1 m from the corner. */
const window = (own: Record<string, unknown> = {}): Command => add('elements', {
  id: 'window', type: 'opening', storey: 'rdc', wall: 'wall-south', kind: 'window', position: given(1), width: given(1.8), sill: given(0.9), height: given(1.35), ...own,
})
const withWindow = (own?: Record<string, unknown>) => house(...shell('wall'), window(own))
/** The same wall, drawn from the east to the west: its first jamb is on the right for somebody in the street. */
const turned = (own?: Record<string, unknown>) => house(
  wall('wall-south', [12, 0], [0, 0], { line: 'right' }), ...shell('wall').slice(1), window(own))
const openingOf = (project: Project) => project.elements['window'] as Opening
const pictureOf = (project: Project) => openingPicture(project, openingOf(project))
const places = (marks: ReadonlyArray<{ at: number }>) => marks.map((mark) => Math.round(mark.at * 1000) / 1000)
const asked = (project: Project) => questions(project).filter(({ concerns }) => concerns.some(({ id }) => id === 'window')).map(({ text }) => text)

describe('an opening as its façade shows it', () => {
  test('unequal uprights stand where they are given, from the jamb on the left', () => {
    const { uprights, glass } = pictureOf(withWindow({ width: given(2.8), mullions: [given(0.7), given(2.1)], transoms: [given(0.5)] }))
    expect(places(uprights)).toEqual([0.7, 2.1])
    // 3 panels above the bar and 3 under it.
    expect(glass).toHaveLength(6)
  })

  test('equal panels have uprights too, with the same glass between them', () => {
    const { uprights, glass, frame } = pictureOf(withWindow({ panels: 3 }))
    expect(uprights).toHaveLength(2)
    // Two sides and two uprights, each as wide as the frame, leave three equal panes.
    for (const { left, right } of glass) expect(right - left).toBeCloseTo((1.8 - 4 * frame) / 3, 9)
  })

  test('a wall drawn the other way is turned round, as somebody in the street sees it', () => {
    const { uprights, isMirrored } = pictureOf(turned({ width: given(2.8), mullions: [given(0.7)] }))
    expect(isMirrored).toBe(true)
    // 2.80 − 0.70
    expect(places(uprights)).toEqual([2.1])
  })

  test('an upright whose place is not known is drawn between the others, and says so', () => {
    const { uprights } = pictureOf(withWindow({ mullions: [given(0.6), unknown] }))
    // Halfway between 0.60 and 1.80.
    expect(uprights.map((one) => ({ ...one, at: Math.round(one.at * 1000) / 1000 }))).toEqual([{ at: 0.6, isOpen: false }, { at: 1.2, isOpen: true }])
  })

  test('a size that is not known keeps its place without a figure', () => {
    const { width, height, isWidthOpen, isHeightOpen } = pictureOf(withWindow({ width: unknown }))
    expect([isWidthOpen, isHeightOpen]).toEqual([true, false])
    // As wide as it is tall: only to have a shape.
    expect([width, height]).toEqual([1.35, 1.35])
  })

  test('the bottom and the top are where their levels put them', () => {
    const { height, floor, levels } = pictureOf(withWindow({ sillAt: at('zero', 0.4), headAt: at('high', -0.5) }))
    // 2.90 − 0.50 − 0.40, and the upper floor is 0.50 over the top.
    expect([height, floor]).toEqual([2, -0.4])
    expect(levels).toEqual([{ at: -0.4, name: 'RDC ±0,00' }, { at: 2.5, name: 'Étage +2,90' }])
    // One level for both is one line.
    expect(pictureOf(withWindow({ sillAt: at('zero', 0.9), headAt: at('zero', 2.1) })).levels).toEqual([{ at: -0.9, name: 'RDC ±0,00' }])
  })

  test('only the sill on this side of the wall is seen', () => {
    const ledge = { out: given(0.06), thickness: given(0.04), beside: given(0.05) }
    expect(pictureOf(withWindow({ ledge: { ...ledge, side: 'right' } })).ledge).toEqual({ left: -0.05, right: 1.85, low: -0.04, high: 0 })
    expect(pictureOf(withWindow({ ledge: { ...ledge, side: 'left' } })).ledge).toBeNull()
  })

  test('the leaf of a door stands beside its fixed part and under its bar, with its hinge as it is seen', () => {
    const door = { kind: 'door', width: given(1.5), sill: given(0), height: given(2.5), leaf: { hinge: 'start', side: 'left' }, mullions: [given(1)], transoms: [given(2.1)] }
    const [leaf] = pictureOf(withWindow(door)).leaves
    expect(leaf!.hinge).toBe('left')
    expect(leaf!.right).toBeLessThan(1)
    expect(leaf!.high).toBeLessThan(2.1)
    // First jamb on the right: 1.50 − 1.00 = 0.50 is where the leaf begins.
    const [other] = pictureOf(turned(door)).leaves
    expect(other!.hinge).toBe('right')
    expect(other!.left).toBeGreaterThan(0.5)
  })
})

describe('an upright that is pulled by hand', () => {
  test('goes to the next centimetre, as the opening counts it', () => {
    expect(pulledTo(pictureOf(withWindow({ mullions: [given(0.6)] })), { field: 'mullions', index: 0 }, 0.253).at).toBe(0.85)
    // Seen at 1.20 from the left, pulled 0.253 to the right: 1.453 from the left is 0.347 from the first jamb.
    expect(pulledTo(pictureOf(turned({ mullions: [given(0.6)] })), { field: 'mullions', index: 0 }, 0.253).at).toBe(0.35)
  })

  test('never leaves the opening, and nothing else moves', () => {
    const project = withWindow({ mullions: [given(0.6), given(1.2)], transoms: [given(0.5)] })
    expect(pulledTo(pictureOf(project), { field: 'mullions', index: 1 }, 5)).toEqual({ field: 'mullions', index: 1, at: 1.79 })
    expect(pulledTo(pictureOf(project), { field: 'transoms', index: 0 }, -5).at).toBe(0.01)
    const shown = openingPicture(project, withPulled(openingOf(project), { field: 'mullions', index: 1, at: 1.4 }))
    expect(places(shown.uprights)).toEqual([0.6, 1.4])
  })

  test('is given to the project in one step', () => {
    const project = withWindow({ mullions: [unknown] })
    expect(asked(project).join()).toContain('montant')
    const placed = after(project, placePart(openingOf(project), 'mullions', 0, given(0.6)))
    expect(openingOf(placed).mullions).toEqual([given(0.6)])
    expect(asked(placed)).toEqual([])
  })
})

describe('what is added to an opening is asked for', () => {
  test('equal panels become as many unequal ones, and back', () => {
    const project = withWindow({ panels: 3 })
    const unequal = after(project, toUnequal([openingOf(project)]))
    // Three panels have two uprights.
    expect(openingOf(unequal)).toMatchObject({ mullions: [unknown, unknown] })
    expect(openingOf(unequal).panels).toBeUndefined()
    expect(asked(unequal)).toHaveLength(2)
    const equal = openingOf(after(unequal, toEqual([openingOf(unequal)])))
    expect([equal.panels, equal.mullions]).toEqual([3, undefined])
  })

  test('one more bar, and the last one taken away leaves nothing behind', () => {
    const project = withWindow()
    const more = after(project, addPart([openingOf(project)], 'transoms'))
    expect(openingOf(more).transoms).toEqual([unknown])
    expect(openingOf(after(more, removePart([openingOf(more)], 'transoms', 0)))).toEqual(openingOf(project))
  })

  test('a sill and splayed jambs come without any figure', () => {
    const project = withWindow()
    const more = after(project, [...addLedge([openingOf(project)], () => 'right'), ...addJambs([openingOf(project)])])
    expect(openingOf(more)).toMatchObject({ ledge: { side: 'right', out: unknown, thickness: unknown, beside: unknown }, jambs: { start: unknown, end: unknown } })
    // How far, how thick and how wide, then two angles.
    expect(asked(more)).toHaveLength(5)
    expect(openingOf(after(more, [...without([openingOf(more)], 'ledge'), ...without([openingOf(more)], 'jambs')]))).toEqual(openingOf(project))
  })

  test('one jamb can be square again, and then the other', () => {
    const project = withWindow({ jambs: { start: given(60), end: given(100) } })
    const one = after(project, squareJamb([openingOf(project)], 'start'))
    expect(openingOf(one).jambs).toEqual({ end: given(100) })
    expect(openingOf(after(one, squareJamb([openingOf(one)], 'end'))).jambs).toBeUndefined()
  })

  test('the top follows a level, and its own height comes back', () => {
    const project = withWindow()
    const followed = after(project, followLevel([openingOf(project)], 'headAt', at('high', -0.6)))
    // 2.90 − 0.60 − 0.90
    expect(pictureOf(followed).height).toBe(1.4)
    expect(pictureOf(after(followed, followLevel([openingOf(followed)], 'headAt', null))).height).toBe(1.35)
  })

  test('a figure that means nothing is refused in the words of the core', () => {
    const project = withWindow({ mullions: [unknown] })
    expect(refusal(project, placePart(openingOf(project), 'mullions', 0, given(0)))).toContain('supérieure à zéro')
  })
})

describe('splayed jambs', () => {
  const angles = { start: given(120), end: given(50) }

  test('both angles are read the same way: more than 90 opens towards the inside', () => {
    expect(turnedAngle('left')(120)).toBe(120)
    // The one on the right is counted from the other direction: 180 − 50.
    expect(turnedAngle('right')(50)).toBe(130)
    expect(turnedAngle('right')(turnedAngle('right')(50))).toBe(50)
    expect([sideOfJamb('start', false), sideOfJamb('start', true)]).toEqual(['left', 'right'])
  })

  test('the picture has the corners of the plan', () => {
    const project = withWindow({ jambs: angles })
    const found = wallShape(project, 'wall-south')
    const corners = found.ok ? found.openings[0]!.polygon.outer : []
    const [start, end] = (['start', 'end'] as const).map((jamb) => jambLine(project, openingOf(project), jamb, false, 0.34, 0.34))
    // The opening goes from 1.00 to 2.80 on the inner face. 0.34 / tan 60° = 0.196, and 0.34 / tan 50° = 0.285.
    expect(start!.front).toBeCloseTo(0.196, 3)
    expect(end!.front).toBeCloseTo(-0.285, 3)
    for (const [x, y] of [[1, 0], [2.8, 0], [1 + start!.front, -0.34], [2.8 + end!.front, -0.34]] as const) {
      expect(Math.min(...corners.map(([a, b]) => Math.hypot(a - x, b - y)))).toBeLessThan(1e-3)
    }
  })
})

describe('the small pictures', () => {
  test('are as large as their place lets them, in the middle of it', () => {
    const place = { width: 200, height: 120, side: 20, above: 10, below: 10 }
    // 160 / 4 = 40 across and 100 / 1 up: 40 for one metre. The box of 1 m stands in the middle of the 120.
    const { scale, x, y } = frameOf({ left: 0, right: 4, low: 0, high: 1 }, place)
    expect([scale, x(0), x(4), y(0), y(1)]).toEqual([40, 20, 180, 80, 40])
  })

  test('what has no place yet is spread between what has one', () => {
    expect(spread([undefined, undefined], [0, 3])).toEqual([1, 2])
    expect(spread([undefined, 2, undefined], [0, 3])).toEqual([1, 2, 2.5])
  })
})

test('a ready finish is added to the project with the sill that takes it, and once', () => {
  const project = withWindow({ ledge: { side: 'right', out: unknown, thickness: unknown } })
  const look = { name: 'Zinc', pattern: 'metal', colour: '#8d9296' } as const
  const dressed = after(project, dressPart(project, [openingOf(project)], ['ledge', 'finish'], look))
  expect(dressed.finishes[openingOf(dressed).ledge!.finish!]).toMatchObject(look)
  expect(Object.keys(after(dressed, dressPart(dressed, [openingOf(dressed)], ['ledge', 'finish'], look)).finishes)).toHaveLength(2)
  expect(openingOf(after(dressed, dressPart(dressed, [openingOf(dressed)], ['ledge', 'finish'], null))).ledge!.finish).toBeUndefined()
})
