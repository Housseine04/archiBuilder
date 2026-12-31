import type { LibraryPiece } from '../types'
import { block, cross, open, oval } from '../lines'
import { loft, move, type Mesh } from '../mesh'
import { model, piece, type Line, type Variant } from '../model'
import { palette } from '../palette'
import { bar, box, cylinder, rectangle, soft } from '../solids'

const HEIGHT = 0.9
const PLINTH = 0.1
const TOP = 0.03
const FRONT = 0.02
const GAP = 0.004

/** A front of a cabinet, seen from -y. */
const front = (width: number, height: number, x: number, y: number, z: number): Mesh =>
  move(soft(width - GAP, FRONT, height - GAP, { z, edge: 0.003 }), x, y)

const handle = (width: number, x: number, y: number, z: number): Mesh => move(box(width, 0.014, 0.012, z), x, y - 0.006)

/** A flat plate with a rectangular hole. */
function plate(width: number, depth: number, z: number, thick: number, hole: { x: number; y: number; width: number; depth: number }): Mesh {
  const outer = (level: number) => rectangle(width, depth, level)
  const inner = (level: number) => rectangle(hole.width, hole.depth, level).map(([x, y, z]) => [x + hole.x, y + hole.y, z] as const)
  return loft([outer(z), outer(z + thick), inner(z + thick), inner(z)], true)
}

function basin(width: number, depth: number, z: number, deep: number): Mesh {
  const ring = (inset: number, level: number) => rectangle(width - 2 * inset, depth - 2 * inset, level, 0.03, 3)
  return loft([ring(0, z - deep), ring(0, z), ring(0.012, z), ring(0.016, z - deep + 0.03), ring(0.04, z - deep + 0.012)])
}

/** A curved spout that stands on z and pours towards -y. */
export function tap(height: number, reach: number, z: number, radius = 0.011): Mesh {
  const r = reach / 2
  const curve = [0, 45, 90, 135, 180].map((angle) => {
    const a = (angle * Math.PI) / 180
    return [0, -r + r * Math.cos(a), z + height - r - radius + r * Math.sin(a)] as const
  })
  return bar([[0, 0, z], ...curve, [0, -reach, z + height - r - radius - 0.04]], radius, 12)
}

const HOB = { width: 0.58, depth: 0.5 }
const rings = (x: number, y: number): Array<[x: number, y: number, width: number]> =>
  [[x - 0.15, y - 0.11, 0.2], [x + 0.15, y - 0.11, 0.16], [x - 0.15, y + 0.12, 0.16], [x + 0.15, y + 0.12, 0.2]]

const hob = (x: number, y: number, z: number): Mesh => move(soft(HOB.width, HOB.depth, 0.008, { z, corner: 0.012, edge: 0.003 }), x, y)
const hobRings = (x: number, y: number, z: number): Mesh[] => rings(x, y).map(([x, y, width]) => move(cylinder(width / 2, 0.001, 20, z), x, y))
const hobSymbol = (x: number, y: number): Line[] => [block(x, y, HOB.width, HOB.depth, 0.02), ...rings(x, y).map(([x, y, width]) => oval(x, y, width))]

type Unit = { width: number; is: 'drawers' | 'sink' | 'oven' | 'dishwasher' }

/** A row of cabinets against a wall. `upper` adds wall cabinets. */
function run(id: string, name: string, units: Unit[], upper: boolean): Variant {
  const width = units.reduce((sum, unit) => sum + unit.width, 0)
  const depth = 0.65
  const total = upper ? 2.2 : 1.23
  let x = -width / 2
  const placed = units.map((unit) => { x += unit.width; return { ...unit, x: x - unit.width / 2 } })
  const of = (is: Unit['is']) => placed.find((unit) => unit.is === is)!
  const sink = { x: of('sink').x, y: 0.0, width: Math.min(0.62, of('sink').width - 0.14), depth: 0.4 }
  const cook = of('oven').x
  const body = HEIGHT - TOP
  const face = -depth / 2 + 0.028 + FRONT / 2
  const y = depth / 2 - 0.35 / 2

  const fronts = placed.flatMap((unit): Mesh[] => {
    const all = body - PLINTH
    if (unit.is === 'drawers') return [0, 1, 2].map((i) => front(unit.width, [0.32, 0.27, all - 0.59][i]!, unit.x, face, PLINTH + [0, 0.32, 0.59][i]!))
    if (unit.is === 'sink') return [-1, 1].map((side) => front(unit.width / 2, all, unit.x + (side * unit.width) / 4, face, PLINTH))
    if (unit.is === 'oven') return [front(unit.width, all - 0.595, unit.x, face, PLINTH)]
    return [front(unit.width, all, unit.x, face, PLINTH)]
  })
  const ovenAt = body - 0.595
  const metal = (): Mesh[] => [
    ...placed.flatMap((unit) => {
      const grip = unit.width - 0.1
      if (unit.is === 'drawers') return [0.32, 0.59, body - PLINTH].map((top) => handle(grip, unit.x, face - FRONT / 2, PLINTH + top - 0.035))
      if (unit.is === 'oven') return [handle(0.46, unit.x, face - FRONT / 2 - 0.012, body - 0.12)]
      return [handle(unit.is === 'sink' ? grip : 0.5, unit.x, face - FRONT / 2, body - 0.035)]
    }),
    move(tap(0.33, 0.2, HEIGHT), sink.x, sink.y + 0.25),
  ]
  const wall = (): LibraryPiece[] => {
    const cabinets = placed.filter((unit) => unit.is !== 'oven')
    return [
      piece(palette.lacquer, true,
        ...cabinets.flatMap((unit) => {
          const doors = unit.width > 0.65 ? [-1, 1] : [0]
          return doors.map((side) => front(unit.width / doors.length, 0.75, unit.x + (side * unit.width) / 4, y - 0.175 + FRONT / 2, 1.45))
        }),
        ...cabinets.map((unit) => move(box(unit.width, 0.33, 0.748, 1.45), unit.x, y + 0.01))),
      piece(palette.graphite, false, move(soft(0.6, 0.35, 0.07, { z: 1.55, edge: 0.01 }), cook, y), move(box(0.26, 0.24, 0.58, 1.62), cook, y + 0.055)),
    ]
  }
  return {
    id, name, size: [width, depth, total],
    pieces: () => [
      piece(palette.lacquer, true, ...fronts, ...[-1, 1].map((side) => move(box(0.018, depth - 0.045, body), side * (width / 2 - 0.009), 0.0225))),
      piece(palette.graphite, false,
        move(box(width - 0.036, depth - 0.12, PLINTH), 0, 0.05),
        // The cabinets stop below the sink.
        move(box(width - 0.036, depth - 0.06, 0.55, PLINTH), 0, 0.02),
        move(box(width - 0.036, 0.01, body - PLINTH, PLINTH), 0, face + 0.018)),
      piece(palette.worktop, false, plate(width, depth, body, TOP, sink)),
      piece(palette.black, false, hob(cook, 0, HEIGHT), move(soft(0.592, FRONT, 0.587, { z: ovenAt + 0.004, edge: 0.003 }), cook, face)),
      piece(palette.steel, false, move(basin(sink.width + 0.002, sink.depth + 0.002, HEIGHT - 0.004, 0.19), sink.x, sink.y), ...metal()),
      piece(palette.graphite, false, ...hobRings(cook, 0, HEIGHT + 0.008)),
      ...(upper ? wall() : []),
    ],
    symbol: () => [
      block(0, 0, width, depth),
      block(sink.x, sink.y, sink.width, sink.depth, 0.05), oval(sink.x, sink.y, 0.05), oval(sink.x, sink.y + 0.25, 0.04),
      ...hobSymbol(cook, 0),
    ],
  }
}

const usual: Unit[] = [{ width: 0.6, is: 'dishwasher' }, { width: 0.8, is: 'sink' }, { width: 0.8, is: 'drawers' }, { width: 0.6, is: 'oven' }]
const short: Unit[] = [{ width: 0.6, is: 'sink' }, { width: 0.6, is: 'drawers' }, { width: 0.6, is: 'oven' }]

function island(id: string, name: string, width: number, depth: number): Variant {
  const body = HEIGHT + 0.02 - 0.04
  const side = 0.04
  const inside = width - 2 * side
  // Cabinets towards -y, an overhang for stools towards +y.
  const cabinet = depth - 0.32
  const y = (cabinet - depth) / 2 + 0.02
  const count = Math.round(inside / 0.6)
  const each = inside / count
  const places = Array.from({ length: count }, (_, i) => (i + 0.5) * each - inside / 2)
  const face = y - cabinet / 2 + FRONT / 2
  const cook = { x: -width / 2 + 0.62, y: -depth / 2 + 0.34 }
  return {
    id, name, size: [width, depth, body + 0.049],
    pieces: () => [
      piece(palette.worktop, false,
        soft(width, depth, 0.04, { z: body, edge: 0.003 }),
        ...[-1, 1].map((end) => move(box(side, depth, body), end * (width - side) / 2, 0))),
      piece(palette.sage, true,
        ...places.flatMap((x) => [front(each, 0.42, x, face, PLINTH), front(each, body - PLINTH - 0.42, x, face, PLINTH + 0.42)]),
        move(box(inside, 0.018, body - PLINTH, PLINTH), 0, y + cabinet / 2 - 0.009)),
      piece(palette.graphite, false,
        move(box(inside, cabinet - 0.1, PLINTH), 0, y),
        move(box(inside, cabinet - 0.042, body - PLINTH, PLINTH), 0, y + 0.002),
        ...hobRings(cook.x, cook.y, body + 0.048)),
      piece(palette.black, false, hob(cook.x, cook.y, body + 0.04)),
      piece(palette.steel, false, ...places.flatMap((x) => [handle(each - 0.1, x, face - FRONT / 2, PLINTH + 0.385), handle(each - 0.1, x, face - FRONT / 2, body - 0.035)])),
    ],
    symbol: () => [block(0, 0, width, depth), ...hobSymbol(cook.x, cook.y)],
  }
}

function fridge(id: string, name: string, width: number, depth: number, height: number, doors: ReadonlyArray<readonly [x: number, z: number, width: number, height: number, hinge: -1 | 1]>): Variant {
  const [thick, feet] = [0.055, 0.04]
  const face = -depth / 2 + 0.035 + thick / 2
  return {
    id, name, size: [width, depth, height],
    pieces: () => [
      piece(palette.steel, true, ...doors.map(([x, z, w, h]) => move(soft(w - 0.005, thick, h - 0.005, { z: feet + z, edge: 0.007 }), x, face))),
      piece(palette.graphite, false,
        move(box(width - 0.004, depth - 0.04 - thick, height - feet, feet), 0, (0.04 + thick) / 2),
        move(box(width - 0.06, depth - 0.18, feet), 0, 0.05)),
      piece(palette.black, false, ...doors.map(([x, z, w, h, hinge]) => {
        const at = x - hinge * (w / 2 - 0.05)
        const [low, high] = [feet + z + h * 0.18, feet + z + h * 0.82]
        const out = face - thick / 2
        return bar([[at, out + 0.004, low], [at, out - 0.024, low + 0.012], [at, out - 0.024, high - 0.012], [at, out + 0.004, high]], 0.009, 6)
      })),
    ],
    symbol: () => [
      block(0, 0, width, depth, 0.01),
      open([-width / 2, -depth / 2 + 0.09], [width / 2, -depth / 2 + 0.09]),
      ...cross(0, 0.045, width, depth - 0.09),
    ],
  }
}

export const kitchen = [
  model('kitchen-run', 'Linéaire de cuisine', 'Cuisine', [
    run('low', 'Meubles bas, 2,80 m', usual, false),
    run('upper', 'Avec meubles hauts, 2,80 m', usual, true),
    run('short', 'Meubles bas, 1,80 m', short, false),
    run('short-upper', 'Avec meubles hauts, 1,80 m', short, true),
  ]),
  model('kitchen-island', 'Îlot de cuisine', 'Cuisine', [
    island('usual', '2,00 × 0,95 m', 2, 0.95),
    island('large', '2,60 × 1,05 m', 2.6, 1.05),
  ]),
  model('fridge', 'Réfrigérateur', 'Cuisine', [
    fridge('usual', 'Une porte et congélateur', 0.7, 0.7, 1.86, [[0, 0, 0.7, 0.64, 1], [0, 0.64, 0.7, 1.18, 1]]),
    fridge('double', 'Deux portes', 0.92, 0.75, 1.79, [[-0.23, 0, 0.46, 1.75, -1], [0.23, 0, 0.46, 1.75, 1]]),
  ]),
]
