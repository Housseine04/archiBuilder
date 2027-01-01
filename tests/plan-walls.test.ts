import { union } from 'polyclip-ts'
import { describe, expect, test } from 'vitest'
import type { Assembly, Element, Param, Path, Point, Project, Value, Wall } from '../src/core/types'
import { area, assemblyThickness, projectRooms, storeyPlan, wallShape, type Polygon, type WallShape } from '../src/plan'
import { assembly, known, layer, loop, opening, room, storey, straight, unknown, wall } from './plan-building'

type Drawn = Extract<WallShape, { ok: true }>

const thick = assembly('thick', 0.3)
const medium = assembly('medium', 0.2)
const thin = assembly('thin', 0.1)
const cavity = assembly(
  'cavity',
  layer('finish', 0.02),
  layer('structure', 0.14),
  layer('insulation', 0.1),
  layer('cavity', 0.04),
  layer('finish', 0.1),
)

function drawn(project: Project, id: string): Drawn {
  const shape = storeyPlan(project, 'ground').walls.get(id)
  if (!shape?.ok) throw new Error(`${id} has no shape`)
  return shape
}

function plan(assemblies: Assembly[], elements: Element[]) {
  const project = storey(assemblies, elements)
  const walls = elements.filter((element) => element.type === 'wall').map((element) => drawn(project, element.id))
  return { project, walls }
}

const rings = ({ outer, holes }: Polygon) =>
  [outer, ...holes].map((ring) => ring.map(([x, y]): [number, number] => [x, y]))

/** The walls taken together. When they overlap, this is less than the sum of their areas. */
function together(walls: Drawn[]) {
  const [first, ...others] = walls.map(({ outline }) => rings(outline))
  const parts = union(first!, ...others).map(([outer, ...holes]) => ({ outer: outer!, holes }))
  return { parts, area: parts.reduce((sum, part) => sum + area(part), 0) }
}

const total = (walls: Drawn[]) => walls.reduce((sum, { outline }) => sum + area(outline), 0)

function expectPoints(ring: readonly Point[], expected: Point[]) {
  const rounded = ring.map(([x, y]) => `${(x + 0).toFixed(4)} ${(y + 0).toFixed(4)}`.replaceAll('-0.0000', '0.0000'))
  expect(rounded.sort()).toEqual(expected.map(([x, y]) => `${x.toFixed(4)} ${y.toFixed(4)}`).sort())
}

describe('one wall', () => {
  // Travelling to the right, the left side is the upper one.
  test.each([
    ['left', -0.3, 0],
    ['centre', -0.15, 0.15],
    ['right', 0, 0.3],
  ] as const)('a path along the %s of the wall', (line, bottom, top) => {
    const { walls } = plan([thick], [wall('w', straight([0, 0], [5, 0]), 'thick', line)])
    expectPoints(walls[0]!.outline.outer, [[0, bottom], [5, bottom], [5, top], [0, top]])
    expect(walls[0]!.thickness).toBeCloseTo(0.3, 9)
  })

  test('layers run from left to right of the direction of travel', () => {
    const { walls } = plan([cavity], [wall('w', straight([0, 0], [5, 0]), 'cavity', 'left')])
    // From the top down: 0,02 + 0,14 + 0,10 + 0,04 + 0,10 = 0,40 m
    const bands = [[0, 0.02], [0.02, 0.16], [0.16, 0.26], [0.26, 0.3], [0.3, 0.4]] as const
    expect(walls[0]!.layers.map((entry) => entry.layer.role)).toEqual(cavity.layers.map(({ role }) => role))
    walls[0]!.layers.forEach(({ polygon }, i) => {
      const [from, to] = bands[i]!
      expectPoints(polygon.outer, [[0, -from], [5, -from], [5, -to], [0, -to]])
    })
  })

  test('a curved wall has the area of its circular band', () => {
    // Half a circle of radius 4 at the centre line: π × (4,15² − 3,85²) / 2 = π × 4 × 0,30 = 3,770 m²
    const { walls } = plan([thick], [wall('w', { points: [[-4, 0], [4, 0]], bulges: { 0: 1 } }, 'thick')])
    expect(area(walls[0]!.outline)).toBeCloseTo(Math.PI * 4 * 0.3, 6)
  })

  test('the corners of its own path are mitred', () => {
    // Centre line 5 + 3 m. Each arm is a trapezium whose middle length is that of the path: (5 + 3) × 0,30
    const { walls } = plan([thick], [wall('w', straight([0, 0], [5, 0], [5, 3]), 'thick')])
    expect(area(walls[0]!.outline)).toBeCloseTo(8 * 0.3, 9)
    expectPoints(walls[0]!.outline.outer, [[0, -0.15], [5.15, -0.15], [5.15, 3], [4.85, 3], [4.85, 0.15], [0, 0.15]])
  })

  test('each layer follows a step that is smaller than the wall is thick', () => {
    // 5 m, then 0,10 m to the left, then 4 m. Every layer has the length of its own line: to the right of the path both corners cancel out.
    const { walls } = plan([cavity], [wall('w', straight([0, 0], [5, 0], [5, 0.1], [9, 0.1]), 'cavity', 'left')])
    expect(walls[0]!.layers.map(({ polygon }) => area(polygon) / (5 + 0.1 + 4)).map((width) => width.toFixed(6)))
      .toEqual(['0.020000', '0.140000', '0.100000', '0.040000', '0.100000'])
  })

  test('a path that returns to its start gives a ring', () => {
    const { walls } = plan([thick], [wall('w', straight([0, 0], [5, 0], [5, 4], [0, 4], [0, 0]), 'thick')])
    const { outer, holes } = walls[0]!.outline
    expectPoints(outer, [[-0.15, -0.15], [5.15, -0.15], [5.15, 4.15], [-0.15, 4.15]])
    expect(holes).toHaveLength(1)
    expectPoints(holes[0]!, [[0.15, 0.15], [4.85, 0.15], [4.85, 3.85], [0.15, 3.85]])
  })
})

describe('corners', () => {
  test('two equal walls at a right angle', () => {
    const { walls } = plan(
      [thick],
      [wall('a', straight([0, 0], [5, 0]), 'thick'), wall('b', straight([5, 0], [5, 4]), 'thick')],
    )
    expectPoints(walls[0]!.outline.outer, [[0, -0.15], [5.15, -0.15], [4.85, 0.15], [0, 0.15]])
    expectPoints(walls[1]!.outline.outer, [[5.15, -0.15], [5.15, 4], [4.85, 4], [4.85, 0.15]])
  })

  test('two walls of different thickness meet along the diagonal between their faces', () => {
    const { walls } = plan(
      [thick, thin],
      [wall('a', straight([0, 0], [5, 0]), 'thick'), wall('b', straight([5, 0], [5, 4]), 'thin')],
    )
    expectPoints(walls[0]!.outline.outer, [[0, -0.15], [5.05, -0.15], [4.95, 0.15], [0, 0.15]])
    expectPoints(walls[1]!.outline.outer, [[5.05, -0.15], [5.05, 4], [4.95, 4], [4.95, 0.15]])
  })

  test('each layer continues around a corner, whichever way the walls were drawn', () => {
    // Outer face 8 × 6 m on the path. The outer leaf is a ring of 8 × 6 − 7,80 × 5,80 = 2,76 m².
    const [w1, w2, w3, w4] = loop([[0, 0], [8, 0], [8, 6], [0, 6]], 'cavity', 'right') as [Wall, Wall, Wall, Wall]
    const mirrored = { ...cavity, id: 'mirrored', layers: cavity.layers.toReversed() }
    const backwards: Wall = { ...w3, path: straight([0, 6], [8, 6]), line: 'left', assembly: 'mirrored' }
    const { walls } = plan([cavity, mirrored], [w1, w2, backwards, w4])

    const leaves = walls.flatMap(({ layers }) => layers.filter(({ layer }) => layer.role === 'finish'))
    const outer = leaves.filter(({ polygon }) => polygon.outer.some(([x, y]) => x === 0 || y === 0 || x === 8 || y === 6))
    expect(outer).toHaveLength(4)
    expect(outer.reduce((sum, { polygon }) => sum + area(polygon), 0)).toBeCloseTo(8 * 6 - 7.8 * 5.8, 9)

    // At the corner (0, 0) the boundary between leaf and cavity turns at (0,10 ; 0,10) in both walls.
    for (const wall of [walls[0]!, walls[3]!]) {
      const corners = wall.layers.flatMap(({ polygon }) => polygon.outer)
      expect(corners.some(([x, y]) => Math.hypot(x - 0.1, y - 0.1) < 1e-9)).toBe(true)
    }
  })

  test('a 45° corner keeps its point', () => {
    const { walls } = plan(
      [thick],
      [wall('a', straight([0, 0], [5, 0]), 'thick'), wall('b', straight([0, 0], [4, 4]), 'thick')],
    )
    // The point stands at 0,15 / sin(22,5°) = 0,392 m from the end of the paths.
    const furthest = Math.max(...walls.flatMap(({ outline }) => outline.outer.map(([x, y]) => (x < 0 ? Math.hypot(x, y) : 0))))
    expect(furthest).toBeCloseTo(0.15 / Math.sin(Math.PI / 8), 6)
  })

  test('a very sharp corner is cut off', () => {
    // 5° between the walls: the point would stand at 0,15 / sin(2,5°) = 3,44 m.
    const far: Point = [5 * Math.cos(Math.PI / 36), 5 * Math.sin(Math.PI / 36)]
    const { walls } = plan(
      [thick],
      [wall('a', straight([0, 0], [5, 0]), 'thick'), wall('b', straight([0, 0], far), 'thick')],
    )
    const furthest = Math.max(...walls.flatMap(({ outline }) => outline.outer.map(([x]) => -x)))
    expect(furthest).toBeLessThan(5 * 0.15)
    expect(total(walls)).toBeCloseTo(together(walls).area, 6)
  })

  test('walls in line with a change of thickness meet square', () => {
    const { walls } = plan(
      [thick, thin],
      [wall('a', straight([0, 0], [5, 0]), 'thick'), wall('b', straight([5, 0], [9, 0]), 'thin')],
    )
    expectPoints(walls[0]!.outline.outer, [[0, -0.15], [5, -0.15], [5, 0.15], [0, 0.15]])
    expectPoints(walls[1]!.outline.outer, [[5, -0.05], [9, -0.05], [9, 0.05], [5, 0.05]])
  })
})

describe('three walls of different heights at a corner', () => {
  // Two walls form the corner of the building, and a third one goes on from it, in line with the first.
  const corner = (south: Param, on: Param, elevation: Value = known(0)) => {
    const upTo = (of: Wall, offset: Param): Wall => ({ ...of, base: { level: 'level' }, top: { level: 'level', offset } })
    const project = storey([thick], [
      upTo(wall('west', straight([0, 4], [0, 0]), 'thick'), known(3)),
      upTo(wall('south', straight([0, 0], [5, 0]), 'thick'), south),
      upTo(wall('on', straight([0, 0], [0, -4]), 'thick'), on),
    ])
    return { ...project, levels: { level: { id: 'level', name: 'Level', elevation } } }
  }
  // The path of the west wall is 4 m long. When it forms the corner, half of the square corner of 0.3 m is added to it.
  const formsCorner = (project: Project, id: string, length: number) => Math.abs(area(drawn(project, id).outline) - length * 0.3) < 1e-6

  test('the two high walls form it, and the low one stops against them', () => {
    const project = corner(known(3), known(0.35))
    expect(formsCorner(project, 'west', 4)).toBe(true)
    expect(formsCorner(project, 'south', 5)).toBe(true)
    // From the face of the south wall, 0.15 m below its path: 4 - 0.15 = 3.85 m long.
    expect(area(drawn(project, 'on').outline)).toBeCloseTo(3.85 * 0.3, 6)
  })

  test('at the same height, or when one is unknown, the walls in line go on and the third stops at their face', () => {
    for (const project of [corner(known(3), known(3)), corner(known(3), unknown), corner(known(3), known(0.35), unknown)]) {
      expect(area(drawn(project, 'south').outline)).toBeCloseTo((5 - 0.15) * 0.3, 6)
      expect(area(drawn(project, 'west').outline)).toBeCloseTo(4 * 0.3, 6)
      expect(area(drawn(project, 'on').outline)).toBeCloseTo(4 * 0.3, 6)
    }
  })
})

describe('T junctions', () => {
  const long = wall('long', straight([0, 0], [6, 0]), 'thick')

  test.each([
    ['on the path of the other wall', 0],
    ['on its face', 0.15],
    ['4 mm short of its face', 0.154],
    ['4 mm past its other face', -0.154],
  ])('a wall that ends %s stops at the face', (_, y) => {
    const { walls } = plan([thick, thin], [long, wall('short', straight([2, 3], [2, y]), 'thin')])
    expectPoints(walls[0]!.outline.outer, [[0, -0.15], [6, -0.15], [6, 0.15], [0, 0.15]])
    expectPoints(walls[1]!.outline.outer, [[1.95, 0.15], [2.05, 0.15], [2.05, 3], [1.95, 3]])
  })

  test('a wall that stops 2 cm short leaves the joint that is drawn', () => {
    const { walls } = plan([thick, thin], [long, wall('short', straight([2, 3], [2, 0.17]), 'thin')])
    expectPoints(walls[1]!.outline.outer, [[1.95, 0.17], [2.05, 0.17], [2.05, 3], [1.95, 3]])
  })

  test('an oblique wall is cut along the face', () => {
    const { walls } = plan([thick, thin], [long, wall('short', straight([5, 3], [2, 0]), 'thin')])
    // At 45°, the 0,10 m wall meets the face over 0,10 × √2 around x = 2,15.
    const half = 0.05 * Math.SQRT2
    const onFace = walls[1]!.outline.outer.filter(([, y]) => Math.abs(y - 0.15) < 1e-9).map(([x]) => x).sort()
    expect(onFace[0]).toBeCloseTo(2.15 - half, 9)
    expect(onFace[1]).toBeCloseTo(2.15 + half, 9)
  })

  test('the same junction, when the long wall is drawn in two parts that meet there', () => {
    const { walls } = plan(
      [thick, thin],
      [
        wall('a', straight([0, 0], [2, 0]), 'thick'),
        wall('b', straight([2, 0], [6, 0]), 'thick'),
        wall('short', straight([2, 3], [2, 0]), 'thin'),
      ],
    )
    expectPoints(walls[0]!.outline.outer, [[0, -0.15], [2, -0.15], [2, 0.15], [0, 0.15]])
    expectPoints(walls[2]!.outline.outer, [[1.95, 0.15], [2.05, 0.15], [2.05, 3], [1.95, 3]])
  })

  test('a partition that ends in a corner does not disturb the corner', () => {
    const { walls } = plan(
      [cavity, thin],
      [
        wall('a', straight([0, 0], [6, 0]), 'cavity', 'right'),
        wall('b', straight([0, 5], [0, 0]), 'cavity', 'right'),
        wall('partition', straight([0, 0], [4, 4]), 'thin'),
      ],
    )
    expectPoints(walls[0]!.outline.outer, [[0, 0], [6, 0], [6, 0.4], [0.4, 0.4]])
    expect(total(walls)).toBeCloseTo(together(walls).area, 6)
  })
})

describe('a wall that ends inside the corner of two others', () => {
  /** The outer corner is at (−0,15 ; −0,15): only the mitre fills the square between it and the ends of the two paths. */
  const ending = (x: number) => plan([thick, thin], [
    wall('a', straight([0, 0], [4, 0]), 'thick'), wall('b', straight([0, 0], [0, 4]), 'thick'),
    wall('c', straight([-4, -0.05], [x, -0.05]), 'thin'), wall('d', straight([-4, 4], [-4, -0.05]), 'thin'), wall('e', straight([0, 4], [-4, 4]), 'thin'),
    room('yard', [-2, 2]),
  ])

  test.each([-0.155, -0.15, -0.145, -0.1, -0.05, -0.005])('ends at its faces, wherever it was drawn: %f', (x) => {
    const { project, walls } = ending(x)
    expect(total(walls)).toBeCloseTo(together(walls).area, 6)
    expect(together(walls).parts).toHaveLength(1)
    // From the corner of its outer faces at −4,05 to the outer face of the corner at −0,15, and back along the inner face from −3,95.
    expectPoints(walls[2]!.outline.outer, [[-4.05, -0.1], [-0.15, -0.1], [-0.15, 0], [-3.95, 0]])
    // Between the faces: 3,95 − 0,15 = 3,80 by 3,95 − 0 = 3,95.
    expect(projectRooms(project).get('yard')!.area).toBeCloseTo(3.8 * 3.95, 6)
  })

  test('the corner itself stays as it was', () => {
    expectPoints(ending(-0.05).walls[0]!.outline.outer, [[-0.15, -0.15], [4, -0.15], [4, 0.15], [0.15, 0.15]])
  })
})

describe('walls never overlap and leave no gap', () => {
  const fan = (count: number, of: (i: number) => string) =>
    Array.from({ length: count }, (_, i) => {
      const angle = 0.3 + (i * 2 * Math.PI) / count
      return wall(`w${i}`, straight([0, 0], [4 * Math.cos(angle), 4 * Math.sin(angle)]), of(i))
    })
  const oblique: Point[] = [[0, 0], [9, 1], [7.5, 6], [1, 7.5]]
  // The middle of the chord is (8,25 ; 3,50). The arc stands off by 0,25 times half the chord, at (8,875 ; 3,6875).
  const curve: Path = { points: [[9, 1], [7.5, 6]], bulges: { 0: -0.25 } }

  test.each<[string, Element[]]>([
    ['three walls at one point', fan(3, () => 'thick')],
    ['four walls at one point', fan(4, () => 'thin')],
    ['five walls of different thickness at one point', fan(5, (i) => ['thick', 'thin', 'cavity'][i % 3]!)],
    ['an oblique plot with partitions', [
      ...loop(oblique, 'cavity', 'right'),
      wall('p1', straight([4, 0.4444], [4.5, 6.6923]), 'thin'),
      wall('p2', straight([4.2, 3], [8.4, 3]), 'thin'),
    ]],
    ['a curved façade with partitions', [
      ...loop(oblique, 'thick', 'right').map((side) => (side.id === 'w2' ? { ...side, path: curve } : side)),
      wall('p1', straight([4, 3], [8.875, 3.6875]), 'thin'),
      wall('p2', straight([4, 0.45], [4, 3]), 'thin'),
    ]],
    ['two partitions that meet a façade in the same place', [
      wall('facade', straight([-4, 0], [4, 0]), 'cavity', 'left'),
      wall('a', straight([0, 0], [3, 1.5]), 'medium'),
      wall('b', straight([-0.15, 0], [-0.15, 3]), 'medium'),
    ]],
    ['four walls that each stop at the next', [
      wall('a', straight([0, 0], [5, 0]), 'thick'),
      wall('b', straight([4, 0], [4, 5]), 'thick'),
      wall('c', straight([4, 4], [-1, 4]), 'thick'),
      wall('d', straight([0, 4], [0, 0]), 'thick'),
    ]],
  ])('%s', (_, elements) => {
    const { walls } = plan([thick, medium, thin, cavity], elements)
    const joined = together(walls)
    expect(total(walls)).toBeCloseTo(joined.area, 6)
    // One drawing in one piece, whose only holes are rooms.
    expect(joined.parts).toHaveLength(1)
    for (const hole of joined.parts[0]!.holes) expect(area({ outer: hole, holes: [] })).toBeGreaterThan(1)
    for (const { outline, layers } of walls) {
      expect(layers.reduce((sum, { polygon }) => sum + area(polygon), 0)).toBeCloseTo(area(outline), 6)
    }
  })
})

describe('openings', () => {
  test('an opening goes through the whole thickness', () => {
    const { walls } = plan(
      [cavity],
      [
        wall('w', straight([0, 0], [5, 0]), 'cavity', 'right'),
        opening('window', 'w', known(1), known(1.4), { sill: known(0.85), height: known(1.3) }),
      ],
    )
    const [window] = walls[0]!.openings
    expectPoints(window!.polygon.outer, [[1, 0], [2.4, 0], [2.4, 0.4], [1, 0.4]])
    expect(window).toMatchObject({ id: 'window', from: 1, to: 2.4, sill: 0.85 })
    // 0,85 + 1,30
    expect(window!.head).toBeCloseTo(2.15, 9)
  })

  test('on a curved wall the opening follows the arc and is cut square at the jambs', () => {
    // Quarter of the way along a half circle of radius 4, 2 m wide at the centre line.
    const from = Math.PI
    const { walls } = plan(
      [thick],
      [
        wall('w', { points: [[-4, 0], [4, 0]], bulges: { 0: 1 } }, 'thick'),
        opening('window', 'w', known(from), known(2)),
      ],
    )
    const { polygon } = walls[0]!.openings[0]!
    // The mean of the inner and outer arcs is 2 m: 2 × 0,30
    expect(area(polygon)).toBeCloseTo(2 * 0.3, 3)
    for (const distance of [from, from + 2]) {
      const angle = Math.PI - distance / 4
      for (const radius of [3.85, 4.15]) {
        const jamb = [radius * Math.cos(angle), radius * Math.sin(angle)] as const
        const gap = Math.min(...polygon.outer.map(([x, y]) => Math.hypot(x - jamb[0], y - jamb[1])))
        expect(gap).toBeLessThan(0.001)
      }
    }
    for (const [x, y] of polygon.outer) {
      expect(Math.min(Math.abs(Math.hypot(x, y) - 3.85), Math.abs(Math.hypot(x, y) - 4.15))).toBeLessThan(0.001)
    }
  })

  test('a corner window turns with the path', () => {
    const { walls } = plan(
      [thick],
      [
        wall('w', straight([0, 0], [5, 0], [5, 4]), 'thick'),
        opening('window', 'w', known(4), known(2)),
      ],
    )
    // From 1 m before the corner to 1 m after it.
    expectPoints(walls[0]!.openings[0]!.polygon.outer, [
      [4, -0.15], [5.15, -0.15], [5.15, 1], [4.85, 1], [4.85, 0.15], [4, 0.15],
    ])
  })

  test('an opening of unknown height is still placed in plan, apart from the complete ones', () => {
    const { project, walls } = plan(
      [thick],
      [
        wall('w', straight([0, 0], [5, 0]), 'thick'),
        opening('door', 'w', known(1), known(0.9), { kind: 'door', height: unknown }),
        opening('window', 'w', unknown, known(1.2)),
      ],
    )
    expect(walls[0]!.openings).toEqual([])
    expect(walls[0]!.incomplete.map(({ id }) => id)).toEqual(['door'])
    expectPoints(walls[0]!.incomplete[0]!.polygon.outer, [[1, -0.15], [1.9, -0.15], [1.9, 0.15], [1, 0.15]])
    const missing = [
      { in: 'elements', id: 'door', field: ['height'] },
      { in: 'elements', id: 'window', field: ['position'] },
    ]
    expect(walls[0]!.missing).toEqual(missing)
    expect(storeyPlan(project, 'ground').missing).toEqual(missing)
  })
})

test('an opening that passes the edge of its wall is placed apart, inside the wall', () => {
  const { walls } = plan([thick], [
    wall('w', straight([0, 0], [5, 0]), 'thick'),
    // From 4.50 to 5.70 m along a wall of 5.00 m, and 0.30 m under its base.
    opening('beyond', 'w', known(4.5), known(1.2)),
    opening('lower', 'w', known(1), known(1.2), { sill: known(-0.3) }),
  ])
  expect(walls[0]!.openings).toEqual([])
  expect(walls[0]!.incomplete.map(({ id }) => id).sort()).toEqual(['beyond', 'lower'])
  expect(Math.max(...walls[0]!.incomplete.flatMap(({ polygon }) => polygon.outer.map(([x]) => x)))).toBeCloseTo(5, 9)
})

describe('unknown values', () => {
  test('a wall without a known thickness has no shape, and says which layer is missing', () => {
    const open = assembly('open', layer('finish', 0.02), layer('structure', unknown), layer('finish', 0.02))
    const project = storey([open], [wall('w', straight([0, 0], [5, 0]), 'open')])
    expect(assemblyThickness(project, 'open')).toBeUndefined()
    expect(wallShape(project, 'w')).toEqual({
      ok: false,
      missing: [{ in: 'assemblies', id: 'open', field: ['layers', 1, 'thickness'] }],
    })
  })

  test('a thickness that follows a global value', () => {
    const shared = assembly('shared', layer('structure', { global: 'party' }), 0.1)
    const globals = (value: typeof unknown) => ({
      party: { id: 'party', name: 'Mur mitoyen', unit: 'm' as const, value },
    })
    const walls = [wall('w', straight([0, 0], [5, 0]), 'shared')]

    const waiting = storey([shared], walls, { globals: globals(unknown) })
    expect(wallShape(waiting, 'w')).toEqual({ ok: false, missing: [{ in: 'globals', id: 'party', field: ['value'] }] })

    const answered = storey([shared], walls, { globals: globals(known(0.25)) })
    expect(assemblyThickness(answered, 'shared')).toBeCloseTo(0.35, 9)
    expect(area(drawn(answered, 'w').outline)).toBeCloseTo(5 * 0.35, 9)
  })

  test('an unknown wall or path', () => {
    const project = storey([thick], [wall('w', straight([1, 1], [1, 1]), 'thick')])
    expect(wallShape(project, 'nobody')).toEqual({ ok: false, missing: [{ in: 'elements', id: 'nobody' }] })
    expect(wallShape(project, 'w')).toEqual({ ok: false, missing: [{ in: 'elements', id: 'w', field: ['path'] }] })
  })
})

test.each<[string, Point[]]>([
  ['goes back over itself', [[2, 0], [2.0004, 0], [0, 5], [2, 0]]],
  ['turns round at its tip', [[2.0004, 2], [2, 7], [2, 1.5]]],
])('a thin wall whose path %s is still drawn', (_, points) => {
  const project = storey([thin], [wall('w', straight(...points), 'thin', 'right'), room('r', [1, 1])])
  expect(area(drawn(project, 'w').outline)).toBeGreaterThan(0)
  expect(() => projectRooms(project)).not.toThrow()
})

test('one wall alone and the whole storey give the same shape', () => {
  const project = storey(
    [cavity, thin],
    [
      ...loop([[0, 0], [9, 1], [7.5, 6], [1, 7.5]], 'cavity', 'right'),
      wall('p', straight([4, 0.4444], [4.5, 6.6923]), 'thin'),
      opening('window', 'w1', known(1), known(1.4)),
    ],
  )
  const { walls } = storeyPlan(project, 'ground')
  for (const [id, shape] of walls) expect(wallShape(project, id)).toEqual(shape)
})
