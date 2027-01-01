import { describe, expect, test } from 'vitest'
import { squareMetres } from '../src/core/french'
import { planDrawing } from '../src/draw'
import { projectRooms } from '../src/plan'
import { contains } from '../src/plan/polygon'
import { analyse } from '../src/project'
import { incompleteVilla, sampleVilla } from '../src/samples/villa'
import { drawn, extent, lengthOf, missingOf, segmentsOf, textsOf, withSettings, type Dot } from './draw-reading'
import { assembly, known, layer, opening, slab, storey, straight, unknown, wall } from './plan-building'

const villa = sampleVilla()
const plans = Object.keys(villa.storeys).map((id) => drawn(planDrawing(villa, id)))

/** A wall of 5.00 m whose heights are known, with one window from 2.00 m to 3.50 m. */
const house = (window: Parameters<typeof opening>[4] = {}, thickness: Parameters<typeof layer>[1] = 0.2) => withSettings(storey(
  [assembly('plain', layer('structure', thickness))],
  [
    { ...wall('wall', straight([0, 0], [5, 0]), 'plain'), top: { level: 'level', offset: known(2.8) } },
    opening('window', 'wall', known(2), known(1.5), { name: 'F1', ...window }),
  ],
))

describe('what the plane cuts', () => {
  test('a window at the height of the cut is open: the wall stops at 2.00 m and starts again at 3.50 m', () => {
    // Sill 0.90 m and head 0.90 + 1.20 = 2.10 m: the plane at 1.20 m passes between them.
    const cut = segmentsOf(drawn(planDrawing(house(), 'ground')), 'cut')
    // Two pieces of wall: 2 × (2.00 + 0.20) + 2 × (1.50 + 0.20) = 7.80 m of outline.
    expect(lengthOf(cut)).toBeCloseTo(7.8, 6)
    expect(cut.flat().filter(([x]) => x > 2.001 && x < 3.499)).toEqual([])
  })

  test('a high window is dashed, and the wall is cut all along', () => {
    // Sill at 1.80 m, above the plane.
    const plan = drawn(planDrawing(house({ sill: known(1.8), height: known(0.6) }), 'ground'))
    expect(lengthOf(segmentsOf(plan, 'cut'))).toBeCloseTo(2 * (5 + 0.2), 6)
    const { left, right } = extent(segmentsOf(plan, 'above').flat())
    expect([left, right]).toEqual([expect.closeTo(2, 6), expect.closeTo(3.5, 6)])
  })

  test('a door has its leaf and its swing, as long as the door is wide', () => {
    const plan = drawn(planDrawing(house({ kind: 'door', width: known(0.9), sill: known(0), height: known(2.1), leaf: { side: 'left', hinge: 'start' } }), 'ground'))
    // 0.90 m × 1000 / 50 = 18 mm.
    expect(plan.marks.flatMap((mark) => (mark.kind === 'arc' ? [[mark.radius, mark.to - mark.from]] : []))).toEqual([[expect.closeTo(18, 4), expect.closeTo(90, 4)]])
  })

  test('the outline of the structure runs around touching walls, without a line between them', () => {
    // Two walls of 0.20 m that meet at a corner: outside 5.10 + 3.10, inside 4.90 + 2.90, and two ends of 0.20 m.
    const corner = withSettings(storey([assembly('plain', 0.2)], [[[0, 0], [5, 0]], [[5, 0], [5, 3]]].map(([from, to], i) => ({
      ...wall(`w${i}`, straight(from as Dot & [number, number], to as Dot & [number, number]), 'plain'), top: { level: 'level', offset: known(2.8) },
    }))))
    expect(lengthOf(segmentsOf(drawn(planDrawing(corner, 'ground')), 'cut'))).toBeCloseTo(5.1 + 3.1 + 4.9 + 2.9 + 0.4, 6)
  })

  test('a hole in the floor has a cross', () => {
    // A floor of 6 × 4 m with a hole of 2 × 1 m: two diagonals of √5 m.
    const floor = withSettings(storey([assembly('floor', 0.2)], [
      slab('slab', straight([0, 0], [6, 0], [6, 4], [0, 4]), { holes: [straight([1, 1], [3, 1], [3, 2], [1, 2])] }),
    ]))
    expect(lengthOf(segmentsOf(drawn(planDrawing(floor, 'ground')), 'far-edge'))).toBeCloseTo(2 * Math.sqrt(5), 6)
  })
})

describe('what is written', () => {
  test('the overall size and the breaks of the wall are dimensioned', () => {
    const sizes = textsOf(drawn(planDrawing(house(), 'ground')).marks, 'dimension')
    expect(sizes).toEqual(expect.arrayContaining(['5,00', '2,00', '1,50']))
  })

  test('every room of the villa has its name and its area', () => {
    const shapes = projectRooms(villa)
    for (const [i, id] of Object.keys(villa.storeys).entries()) {
      const texts = textsOf(plans[i]!.marks)
      const rooms = Object.values(villa.elements).filter((element) => element.type === 'room' && element.storey === id)
      expect(rooms.length).toBeGreaterThan(3)
      for (const room of rooms) {
        expect(texts.join(' ')).toContain(room.name!)
        expect(texts).toContain(squareMetres(shapes.get(room.id)!.area!))
      }
    }
  })

  test('names of doors and windows are written only when they are asked for', () => {
    expect(textsOf(drawn(planDrawing(house(), 'ground')).marks)).not.toContain('F1')
    expect(textsOf(drawn(planDrawing(house(), 'ground', { openingLabels: true })).marks)).toContain('F1')
  })

  test('both section lines are marked at each end with their letter', () => {
    for (const plan of plans) expect(textsOf(plan.marks, 'mark').sort()).toEqual(['A', 'A', 'B', 'B'])
  })
})

test('a furnished room has both its inside dimensions, and they go on behind the furniture', { timeout: 60_000 }, () => {
  const rooms = projectRooms(villa)
  const figuresIn = (plan: typeof plans[number], name: string) => {
    const { boundary } = [...rooms].find(([id, { boundary }]) => boundary && villa.elements[id]!.name === name)![1]
    return plan.marks.flatMap((mark) => (mark.kind === 'text' && mark.ink === 'dimension' && contains(boundary!, [(mark.at[0] - plan.origin[0]) / 20, (mark.at[1] - plan.origin[1]) / 20]) ? [mark.text] : [])).sort()
  }
  const [ground, first, second] = plans as [typeof plans[number], typeof plans[number], typeof plans[number]]
  // A table stands across the dining room, a bed across the bedroom, a desk and a wardrobe along the walls of the study.
  expect(figuresIn(ground, 'Salle à manger')).toEqual(['4,30', '4,40'])
  expect(figuresIn(ground, 'Bureau')).toEqual(['2,95', '3,95'])
  expect(figuresIn(ground, 'Cuisine')).toEqual(['4,40', '4,90'])
  expect(figuresIn(ground, 'WC')).toEqual(['1,425', '2,35'])
  expect(figuresIn(second, 'Chambre')).toEqual(['3,35', '4,30'])
  expect(figuresIn(second, 'Salon')).toEqual(['3,35', '4,90'])
  // Its wall on the west, 4.75 m long, faces two slanted ones: no width is square to two walls. The figure stands between its two beds.
  expect(figuresIn(first, 'Chambre 2')).toEqual(['4,75'])
})

describe('what is not known yet', () => {
  test('nothing is drawn without a scale or the height of the cut', () => {
    const open = { plan: null, section: null, elevation: null }
    expect(missingOf(planDrawing(withSettings(villa, { scales: open, planCut: null }), 'ground'))).toEqual([
      "Choisissez l'échelle des plans.", 'Choisissez la hauteur à laquelle les plans sont coupés.',
    ])
    expect(missingOf(planDrawing(villa, 'gone'))).toEqual(["Cet étage n'existe plus."])
    expect(missingOf(planDrawing(withSettings(storey([], [])), 'ground'))).toEqual(["Cet étage n'a encore rien à dessiner."])
  })

  test('a wall without a thickness is a dashed line, and its window is said to be missing', () => {
    const plan = drawn(planDrawing(house({}, unknown), 'ground'))
    expect(segmentsOf(plan, 'cut')).toEqual([])
    // The wall, and the two jambs of its window: 1.6 mm on both sides of the line, 0.16 m at 1:50.
    expect(lengthOf(segmentsOf(plan, 'incomplete'))).toBeCloseTo(5 + 2 * 0.16, 6)
    expect(plan.notes.join(' ')).toContain('Non dessiné, car une valeur manque : la fenêtre « F1 ».')
  })

  test('a window without a sill is shown as incomplete, not as open', () => {
    const plan = drawn(planDrawing(house({ sill: unknown }), 'ground'))
    // Its outline through the wall: 2 × (1.50 + 0.20) m.
    expect(lengthOf(segmentsOf(plan, 'incomplete'))).toBeCloseTo(3.4, 6)
    expect(segmentsOf(plan, 'opening')).toEqual([])
  })

  test('a proposed value has its own quiet sign, and is listed', () => {
    const plan = drawn(planDrawing(house({ sill: { status: 'proposed', value: 0.9, origin: { kind: 'architect' }, certainty: 0.5 } }), 'ground'))
    // The outline of the window through the wall: 2 × (1.50 + 0.20) m.
    expect(lengthOf(segmentsOf(plan, 'proposed'))).toBeCloseTo(3.4, 6)
    expect(segmentsOf(plan, 'incomplete')).toEqual([])
    expect(plan.notes.join(' ')).toContain('Valeurs proposées, à confirmer : la fenêtre « F1 ».')
  })

  test('the plan lists the questions about its own storey', () => {
    const open = incompleteVilla()
    const questions = analyse(open).questions.map(({ text }) => text)
    const [thickness] = questions.filter((text) => text.includes('épaisseur'))
    expect(drawn(planDrawing(open, 'ground')).notes).toContain(thickness)
    expect(drawn(planDrawing(open, 'second')).notes).not.toContain(thickness)
    expect(drawn(planDrawing(open, 'second')).notes).toContain(questions.find((text) => text.includes('« Toiture »')))
  })
})
