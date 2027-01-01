import { describe, expect, test } from 'vitest'
import type { Assembly, Element, Path, Point, Settings } from '../src/core/types'
import { area, storeyPlan, type RoomShape } from '../src/plan'
import {
  assembly, known, layer, loop, opening, pillar, railing, room, slab, storey, straight, unknown, wall,
} from './plan-building'

const thick = assembly('thick', 0.3)
const thin = assembly('thin', 0.1)

function rooms(assemblies: Assembly[], elements: Element[], areaRule?: Settings['areaRule']): Map<string, RoomShape> {
  const plan = storeyPlan(storey(assemblies, elements, { areaRule }), 'ground')
  return new Map(plan.rooms.map((shape) => [shape.id, shape]))
}

const rectangle: Point[] = [[0, 0], [5, 0], [5, 4], [0, 4]]

describe('areas checked by hand', () => {
  test.each([
    // The walls are drawn anticlockwise, so the room is on their left.
    ['left', 5 * 4],
    ['centre', 4.7 * 3.7],
    ['right', 4.4 * 3.4],
  ] as const)('a rectangle of 5 × 4 m with the path along the %s of the walls', (line, expected) => {
    const room1 = rooms([thick], [...loop(rectangle, 'thick', line), room('r', [2, 2])]).get('r')!
    expect(room1.area).toBeCloseTo(expected, 9)
    expect(room1.boundary!.outer).toHaveLength(4)
    expect(room1.missing).toEqual([])
  })

  test('an L shape', () => {
    // Centre lines 6 × 3 m plus 2 × 2 m, walls of 0,10 m: 5,90 × 2,90 + 1,90 × 2,00
    const corners: Point[] = [[0, 0], [6, 0], [6, 3], [2, 3], [2, 5], [0, 5]]
    const shape = rooms([thin], [...loop(corners, 'thin'), room('r', [1, 1])]).get('r')!
    expect(shape.area).toBeCloseTo(5.9 * 2.9 + 1.9 * 2, 9)
    expect(shape.boundary!.outer).toHaveLength(6)
  })

  // The right half of the lower side of a house of 8 × 5 m stands back by a step that is smaller than its walls are thick.
  describe.each([0.05, 0.2, 0.4])('a façade of 0,45 m with a step of %d m', (step) => {
    const facade = assembly('facade', 0.45)
    const corners: Point[] = [[0, 0], [4, 0], [4, step], [8, step], [8, 5], [0, 5]]
    test.each([
      ['one wall, drawn along its inner face', 'left', [wall('w', straight(...corners, corners[0]!), 'facade', 'left')], 8 * 5 - 4 * step],
      ['six walls, drawn along their inner face', 'left', loop(corners, 'facade', 'left'), 8 * 5 - 4 * step],
      // Inside: 8 − 0,90 by 5 − 0,90 m, less the step, which goes from x = 4 − 0,45 to x = 8 − 0,45.
      ['one wall, drawn along its outer face', 'right', [wall('w', straight(...corners, corners[0]!), 'facade', 'right')], 7.1 * 4.1 - 4 * step],
      ['six walls, drawn along their outer face', 'right', loop(corners, 'facade', 'right'), 7.1 * 4.1 - 4 * step],
    ] as const)('%s', (_, line, walls, expected) => {
      const plan = storeyPlan(storey([facade], [...walls, room('r', [2, 2])]), 'ground')
      expect(plan.rooms[0]!.area).toBeCloseTo(expected, 6)
      // The step moves a part of the wall and adds nothing: 8,90 × 5,90 − 8 × 5 = 12,51 m², or 8 × 5 − 7,10 × 4,10 = 10,89 m².
      const drawn = [...plan.walls.values()].flatMap((shape) => (shape.ok ? [area(shape.outline)] : []))
      expect(drawn.reduce((sum, one) => sum + one, 0)).toBeCloseTo(line === 'left' ? 12.51 : 10.89, 6)
    })
  })

  test('an oblique plot', () => {
    // Inner faces: parallel sides 8 and 5 m, 4 m apart. The slanting side is a 3-4-5 triangle.
    const corners: Point[] = [[0, 0], [8, 0], [5, 4], [0, 4]]
    const inside = rooms([thick], [...loop(corners, 'thick', 'left'), room('r', [2, 2])]).get('r')!
    expect(inside.area).toBeCloseTo(((8 + 5) / 2) * 4, 9)

    // The same lines at the centre of walls of 0,30 m. The four faces move 0,15 m inwards:
    // height 4 − 0,30 = 3,70 m. The slanting face x = 8 − 0,75 y moves by 0,15 × 5/4 = 0,1875 m along x.
    // At y = 0,15: 8 − 0,1125 − 0,1875 − 0,15 = 7,55 m. At y = 3,85: 7,55 − 0,75 × 3,70 = 4,775 m.
    const centred = rooms([thick], [...loop(corners, 'thick'), room('r', [2, 2])]).get('r')!
    expect(centred.area).toBeCloseTo(((7.55 + 4.775) / 2) * 3.7, 9)
  })

  test('a hole in the floor is not floor, unless another slab fills it', () => {
    const walls = loop(rectangle, 'thick', 'left')
    const hole = (x: number, y: number, w: number, d: number): Path => ({ points: [[x, y], [x + w, y], [x + w, y + d], [x, y + d]] })
    // Around a stair: 2.50 × 1.00 m. The other one goes 0.50 m into the wall, so 0.50 × 1.00 m of it is in the room.
    const pierced = slab('floor', { points: rectangle }, { holes: [hole(1, 1, 2.5, 1), hole(4.5, 2.5, 1, 1)] })
    const floors = (...more: Element[]) => rooms([thick], [...walls, pierced, ...more, room('r', [0.5, 0.5])]).get('r')!
    expect(floors().area).toBeCloseTo(5 * 4 - 2.5 - 0.5, 9)
    // What surrounds the room does not change: its sizes are between its walls.
    expect(floors().boundary!.holes).toEqual([])
    expect(floors(slab('glass', hole(1, 1, 1.5, 1))).area).toBeCloseTo(5 * 4 - 1 - 0.5, 9)
  })

  test('a room closed by a curved wall', () => {
    // Half a disc of radius 4 at the inner faces: π × 4² / 2 = 25,13 m²
    const elements = (line: 'left' | 'centre'): Element[] => [
      wall('flat', straight([-4, 0], [4, 0]), 'thick', line),
      wall('round', { points: [[4, 0], [-4, 0]], bulges: { 0: -1 } }, 'thick', line),
      room('r', [0, 1]),
    ]
    expect(rooms([thick], elements('left')).get('r')!.area).toBeCloseTo((Math.PI * 16) / 2, 6)

    // On the centre lines, the disc has a radius of 3,85 m and its lowest 0,15 m is cut off:
    // half disc − 0,15 × 2 × 3,85, give or take the 0,15³ / (3 × 3,85) of the curve at the cut.
    const cut = (Math.PI * 3.85 ** 2) / 2 - (0.15 * Math.sqrt(3.85 ** 2 - 0.15 ** 2) + 3.85 ** 2 * Math.asin(0.15 / 3.85))
    expect(rooms([thick], elements('centre')).get('r')!.area).toBeCloseTo(cut, 3)
  })

  test('two rooms on both sides of a partition', () => {
    // Inside 4,70 × 3,70 m. The partition of 0,10 m is centred on x = 2.
    const plan = rooms(
      [thick, thin],
      [
        ...loop(rectangle, 'thick'),
        wall('p', straight([2, 0], [2, 4]), 'thin'),
        room('left', [1, 2]),
        room('right', [4, 2]),
      ],
    )
    expect(plan.get('left')!.area).toBeCloseTo((2 - 0.05 - 0.15) * 3.7, 9)
    expect(plan.get('right')!.area).toBeCloseTo((5 - 0.15 - 2 - 0.05) * 3.7, 9)
  })
})

describe('the area rule', () => {
  // Outer face 8 × 6 m on the path. From inside: 0,02 plaster, 0,14 structure, 0,10 insulation, 0,04 cavity, 0,10 brick.
  const cavity = assembly(
    'cavity',
    layer('finish', 0.02),
    layer('structure', 0.14),
    layer('insulation', 0.1),
    layer('cavity', 0.04),
    layer('finish', 0.1),
  )
  const plastered = assembly('plastered', layer('finish', 0.015), layer('structure', 0.1), layer('finish', 0.015))
  const house: Element[] = [
    ...loop([[0, 0], [8, 0], [8, 6], [0, 6]], 'cavity', 'right'),
    wall('p', straight([3, 0.4], [3, 5.6]), 'plastered'),
    room('left', [1, 2]),
    room('right', [5, 2]),
  ]

  test('up to the finished faces', () => {
    // 0,40 m of façade, half of 0,13 m of partition.
    const plan = rooms([cavity, plastered], house, 'finished-faces')
    expect(plan.get('left')!.area).toBeCloseTo((3 - 0.065 - 0.4) * (6 - 0.8), 9)
    expect(plan.get('right')!.area).toBeCloseTo((8 - 0.4 - 3 - 0.065) * (6 - 0.8), 9)
  })

  test('up to the structure', () => {
    // The plaster now belongs to the room: 0,38 m of façade, half of 0,10 m of partition.
    const plan = rooms([cavity, plastered], house, 'structure-faces')
    expect(plan.get('left')!.area).toBeCloseTo((3 - 0.05 - 0.38) * (6 - 0.76), 9)
    expect(plan.get('right')!.area).toBeCloseTo((8 - 0.38 - 3 - 0.05) * (6 - 0.76), 9)
  })

  test.each([0.13, 0.14, 0.16])('up to the structure, behind %d m of insulation on the inside', (insulation) => {
    // Inner faces 8 × 5 m on the path. From inside: 0,013 plaster, the insulation, 0,20 block, 0,015 render.
    const inside = assembly('inside', layer('finish', 0.013), layer('insulation', insulation), layer('structure', 0.2), layer('finish', 0.015))
    const studs = assembly('studs', layer('finish', 0.012), layer('structure', 0.048), layer('finish', 0.012))
    const plan = rooms([inside, studs], [
      ...loop([[0, 0], [8, 0], [8, 5], [0, 5]], 'inside', 'left'), wall('p', straight([3, 0], [3, 5]), 'studs'), room('left', [1, 2]), room('right', [5, 2]),
    ], 'structure-faces')
    // The plaster and the insulation belong to the rooms. The partition stops at the face of the insulation, and its structure is 0,048 m thick.
    const behind = 0.013 + insulation
    expect(plan.get('left')!.area).toBeCloseTo((3 - 0.024 + behind) * (5 + 2 * behind), 9)
    expect(plan.get('right')!.area).toBeCloseTo((5 - 0.024 + behind) * (5 + 2 * behind), 9)
  })

  test('without a rule the room is drawn and has no area', () => {
    const shape = rooms([cavity, plastered], house, null).get('left')!
    expect(shape.area).toBeNull()
    expect(shape.missing).toEqual([])
    expect(area(shape.boundary!)).toBeCloseTo((3 - 0.065 - 0.4) * (6 - 0.8), 9)
  })
})

describe('what closes a room', () => {
  test('doors, windows and glazed walls', () => {
    const shape = rooms(
      [thick],
      [
        ...loop(rectangle, 'thick'),
        opening('door', 'w1', known(1), known(0.9), { kind: 'door' }),
        opening('glass', 'w2', known(0.5), known(3), { kind: 'glazed', height: unknown }),
        room('r', [2, 2]),
      ],
    ).get('r')!
    expect(shape.area).toBeCloseTo(4.7 * 3.7, 9)
  })

  test('a room with a side missing is open', () => {
    const sides = loop(rectangle, 'thick').slice(0, 3)
    expect(rooms([thick], [...sides, room('r', [2, 2])]).get('r')).toEqual({
      id: 'r', boundary: null, area: null, missing: [],
    })
  })

  test.each([
    ['4 mm before the face of the façade', 'left', 0.004],
    ['4 mm past its other face', 'right', -0.004],
  ] as const)('a partition that ends %s', (_, line, y) => {
    const facade = assembly('facade', 0.45)
    const plan = rooms([facade, thin], [
      ...loop([[0, 0], [8, 0], [8, 5], [0, 5]], 'facade', line), wall('p', straight([3, 5], [3, y]), 'thin'), room('a', [1, 2]), room('b', [5, 2]),
    ])
    // Half of the partition is 0,05 m. On the right of the path, the façades take 0,45 m from the inside.
    const [side, depth] = line === 'left' ? [0, 5] : [0.45, 4.1]
    expect(plan.get('a')!.area).toBeCloseTo((3 - 0.05 - side) * depth, 9)
    expect(plan.get('b')!.area).toBeCloseTo((8 - 3 - 0.05 - side) * depth, 9)
  })

  test('a railing does not close an interior room', () => {
    const elements = [...loop(rectangle, 'thick').slice(0, 3), railing('rail', straight([0, 4], [0, 0])), room('r', [2, 2])]
    expect(rooms([thick], elements).get('r')!.boundary).toBeNull()
  })

  test('a point inside a wall is not in a room', () => {
    expect(rooms([thick], [...loop(rectangle, 'thick'), room('r', [2, 0.1])]).get('r')!.boundary).toBeNull()
  })

  test('a pillar and a separate block are holes, a pillar against a wall is a notch', () => {
    const square = (x: number, y: number, side: number): Path => ({
      points: [[x, y], [x + side, y], [x + side, y + side], [x, y + side]],
    })
    const shape = rooms(
      [thick, thin],
      [
        ...loop(rectangle, 'thick'),
        pillar('free', square(1, 1, 0.4)),
        pillar('against', square(0.15, 2, 0.3)),
        // A shaft of 1 × 1 m outside: centre lines of 0,90 m, walls of 0,10 m.
        ...loop([[3, 2], [3.9, 2], [3.9, 2.9], [3, 2.9]], 'thin', 'centre', 's'),
        room('r', [2, 0.5]),
        room('shaft', [3.5, 2.5]),
      ],
    )
    const { boundary, area: size } = shape.get('r')!
    expect(size).toBeCloseTo(4.7 * 3.7 - 0.4 * 0.4 - 0.3 * 0.3 - 1 * 1, 9)
    expect(boundary!.holes).toHaveLength(2)
    expect(shape.get('shaft')!.area).toBeCloseTo(0.8 * 0.8, 9)
  })
})

describe('terraces', () => {
  const facade = wall('w', straight([0, 0], [8, 0]), 'thick', 'left')

  test('railings close a terrace against the façade', () => {
    // The outer face is at y = −0,30. The railings stand 2 m further, 5 m apart.
    const shape = rooms(
      [thick],
      [facade, railing('rail', straight([1, -0.3], [1, -2.3], [6, -2.3], [6, -0.3])), room('t', [3, -1], 'terrace')],
    ).get('t')!
    expect(shape.area).toBeCloseTo(5 * 2, 6)
  })

  test('without a railing, the edge of the slab closes it', () => {
    const floor = slab('floor', { points: [[0, 0], [0, -1.8], [8, -1.8], [8, 0]] })
    const shape = rooms([thick], [facade, floor, room('t', [3, -1], 'terrace')]).get('t')!
    expect(shape.area).toBeCloseTo(8 * (1.8 - 0.3), 6)
  })

  test('two slabs side by side at the same height are one floor', () => {
    const inside = slab('inside', { points: [[0, -0.32], [8, -0.32], [8, 5], [0, 5]] })
    const outside = slab('outside', { points: [[0, -0.32], [0, -1.8], [8, -1.8], [8, -0.32]] })
    const elements = [facade, inside, outside, room('t', [3, -1], 'terrace')]
    // The joint between the slabs, 2 cm in front of the façade, is not an edge.
    expect(rooms([thick], elements).get('t')!.area).toBeCloseTo(8 * (1.8 - 0.3), 6)

    const lower = { ...outside, top: { level: 'level', offset: known(-0.15) } }
    expect(rooms([thick], [facade, inside, lower, elements[3]!]).get('t')!.area).toBeCloseTo(8 * (1.8 - 0.32), 6)
  })

  test('a loggia between two side walls', () => {
    const shape = rooms(
      [thick, thin],
      [
        facade,
        wall('a', straight([2, 0], [2, -1.5]), 'thin'),
        wall('b', straight([5, 0], [5, -1.5]), 'thin'),
        railing('rail', straight([2, -1.4], [5, -1.4])),
        room('t', [3, -1], 'terrace'),
      ],
    ).get('t')!
    expect(shape.area).toBeCloseTo((3 - 0.1) * (1.4 - 0.3), 6)
  })
})

describe('unknown thicknesses', () => {
  const open = assembly('open', layer('finish', 0.02), layer('structure', unknown))
  const missing = [{ in: 'assemblies', id: 'open', field: ['layers', 1, 'thickness'] }]
  // Three rooms in a row. Only the last wall is of unknown thickness.
  const row: Element[] = [
    wall('south', straight([0, 0], [9, 0]), 'thick'),
    wall('north', straight([9, 4], [0, 4]), 'thick'),
    wall('west', straight([0, 4], [0, 0]), 'thick'),
    wall('p1', straight([3, 0], [3, 4]), 'thin'),
    wall('p2', straight([6, 0], [6, 4]), 'thin'),
    wall('east', straight([9, 0], [9, 4]), 'open'),
    room('first', [1, 2]),
    room('second', [4, 2]),
    room('third', [8, 2]),
  ]

  test('only the rooms that touch the wall wait for its thickness', () => {
    const plan = rooms([thick, thin, open], row)
    expect(plan.get('first')!.area).toBeCloseTo((3 - 0.05 - 0.15) * 3.7, 9)
    expect(plan.get('second')!.area).toBeCloseTo((3 - 0.1) * 3.7, 9)
    expect(plan.get('third')).toEqual({ id: 'third', boundary: null, area: null, missing })
  })

  test('a wall that only sticks into the room counts as well', () => {
    const elements = [...loop(rectangle, 'thick'), wall('stub', straight([2, 0], [2, 1]), 'open'), room('r', [4, 2])]
    expect(rooms([thick, open], elements).get('r')).toEqual({ id: 'r', boundary: null, area: null, missing })
  })

  test('the storey lists each missing value once', () => {
    const plan = storeyPlan(storey([thick, thin, open], row), 'ground')
    expect(plan.missing).toEqual(missing)
  })
})

test('the project is left untouched, and the result does not depend on the order of its elements', () => {
  const elements: Element[] = [
    ...loop([[0, 0], [9, 1], [7.5, 6], [1, 7.5]], 'thick', 'right'),
    wall('p', straight([4, 0.4444], [4.5, 6.6923]), 'thin'),
    opening('window', 'w1', known(1), known(1.4)),
    pillar('post', { points: [[2, 3], [2.4, 3], [2.4, 3.4], [2, 3.4]] }),
    room('r', [6, 3]),
    room('s', [1.5, 2]),
  ]
  const freeze = <T>(value: T): T => {
    if (typeof value === 'object' && value !== null) Object.values(Object.freeze(value)).forEach(freeze)
    return value
  }
  const plan = storeyPlan(freeze(storey([thick, thin], elements)), 'ground')
  const again = storeyPlan(freeze(storey([thick, thin], elements.toReversed())), 'ground')
  expect(again.rooms).toEqual(plan.rooms)
  expect([...again.walls]).toEqual([...plan.walls])
})
