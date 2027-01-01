import type { LibraryPiece } from '../types'
import { arc, block, closed, open, oval } from '../lines'
import { loft, move, turn, type Mesh, type Spot } from '../mesh'
import { model, piece, type Variant } from '../model'
import { palette } from '../palette'
import { bar, box, corners, ellipse, leg, soft, turned } from '../solids'

// ---------------------------------------------------------------- counter

const COUNTER = { depth: 0.62, height: 1.1, top: 0.04, plinth: 0.08, overhang: 0.22, side: 0.03 }

/** Stools stand towards +y, in front of the slats. Towards -y, open shelves. */
function counter(id: string, name: string, width: number): Variant {
  const { depth, height, top, plinth, overhang, side } = COUNTER
  const [back, face] = [0.01 - depth / 2, depth / 2 - overhang]
  const body = height - top
  const inside = depth - overhang - 0.01
  const y = (back + face) / 2
  const count = Math.round((width - 0.08) / 0.055)
  const step = (width - 0.08) / count
  const bays = Math.max(2, Math.round(width / 0.9))
  const bay = (width - 0.08 - side) / bays
  return {
    id, name, size: [width, depth, height],
    pieces: () => [
      piece(palette.worktop, false, soft(width, depth, top, { z: body, edge: 0.004 })),
      piece(palette.oak, true,
        ...Array.from({ length: count }, (_, i) => move(soft(step - 0.014, 0.022, body - plinth - 0.006, { z: plinth, edge: 0.004 }), (i + 0.5) * step - (width - 0.08) / 2, face - 0.011)),
        ...Array.from({ length: bays + 1 }, (_, i) => move(box(side, inside - 0.036, body - plinth, plinth), i * bay - (bays * bay) / 2, y - 0.018)),
        ...[plinth, 0.43, 0.77].map((z) => move(box(width - 0.08, inside - 0.05, 0.022, z), 0, y - 0.011))),
      piece(palette.graphite, false,
        move(box(width - 0.16, inside - 0.08, plinth), 0, y),
        move(box(width - 0.08, 0.014, body - plinth, plinth), 0, face - 0.029)),
      piece(palette.black, false,
        bar([[-width / 2 + 0.1, face + 0.11, 0.2], [width / 2 - 0.1, face + 0.11, 0.2]], 0.016, 10),
        ...[-1, 1].map((end) => bar([[end * (width / 2 - 0.25), face - 0.004, 0.2], [end * (width / 2 - 0.25), face + 0.11, 0.2]], 0.01, 8))),
    ],
    symbol: () => [block(0, 0, width, depth, 0.01), open([-width / 2, face], [width / 2, face])],
  }
}

// ---------------------------------------------------------------- stools

/** In front of a counter of 1.10 m. */
const SEAT = 0.76

const round: Variant = {
  id: 'round', name: 'Assise ronde', size: [0.42, 0.42, SEAT],
  pieces: () => [
    piece(palette.clay, true, turned([[0.15, SEAT - 0.07], [0.18, SEAT - 0.062], [0.186, SEAT - 0.035], [0.178, SEAT - 0.012], [0.15, SEAT - 0.002], [0.08, SEAT]], 32)),
    piece(palette.black, false,
      turned([[0.21, 0], [0.21, 0.01], [0.2, 0.016], [0.035, 0.028], [0.027, 0.06], [0.027, 0.4], [0.019, 0.41], [0.019, SEAT - 0.1], [0.1, SEAT - 0.08], [0.1, SEAT - 0.068]], 28),
      footring(0.155, 0.3), ...[90, 210, 330].map((angle) => turn(bar([[0.02, 0, 0.3], [0.152, 0, 0.3]], 0.008, 6), 'z', angle))),
  ],
  symbol: () => [oval(0, 0, 0.42), oval(0, 0, 0.37), oval(0, 0, 0.3)],
}

/** A round bar that comes back to where it starts. */
function footring(radius: number, z: number): Mesh {
  const thick = 0.011
  const at = (angle: number) => ellipse(2 * (radius + thick * Math.cos(angle)), 2 * (radius + thick * Math.cos(angle)), z + thick * Math.sin(angle), 28)
  return loft(Array.from({ length: 8 }, (_, i) => at((2 * Math.PI * i) / 8)), true)
}

/** A seat with a low back, on four legs. */
const backed: Variant = {
  id: 'back', name: 'Avec dossier', size: [0.45, 0.47, 0.98],
  pieces: (): LibraryPiece[] => {
    const frame = (x: number, y: number, z: number): Spot => [x * (0.15 + 0.062 * (1 - z / SEAT)) / 0.15, y * (0.15 + 0.062 * (1 - z / SEAT)) / 0.15, z]
    const step = (z: number, a: readonly [number, number], b: readonly [number, number]) => bar([frame(...a, z), frame(...b, z)], 0.009, 8)
    return [
      piece(palette.graphite, true,
        move(soft(0.41, 0.4, 0.06, { z: SEAT - 0.06, corner: 0.09, edge: 0.018, steps: 4 }), 0, -0.015),
        backrest()),
      piece(palette.oak, false,
        ...corners(0.15, 0.15, (x, y) => leg(frame(x, y, SEAT - 0.05), frame(x, y, 0), 0.017, 0.012, 10)),
        ...[-1, 1].map((side) => step(0.42, [side * 0.15, -0.15], [side * 0.15, 0.15])), step(0.42, [-0.15, 0.15], [0.15, 0.15])),
      piece(palette.black, false, step(0.28, [-0.15, -0.15], [0.15, -0.15])),
    ]
  },
  symbol: () => [open([-0.205, 0.092], ...arc(-0.115, -0.14, 0.18, 0.18, 180, 270), ...arc(0.115, -0.14, 0.18, 0.18, 270, 360), [0.205, 0.092]), closed(...arcOf(0.225, 0.2), ...arcOf(0.195, 0.172).reverse())],
}

/** The back follows the seat: in plan, a flat curve from one side to the other. */
const arcOf = (width: number, depth: number): [number, number][] =>
  Array.from({ length: 15 }, (_, i) => {
    const angle = Math.PI * (0.06 + (0.88 * i) / 14)
    return [width * Math.cos(angle), 0.035 + depth * Math.sin(angle) ** 0.7]
  })

function backrest(): Mesh {
  const [outside, inside] = [arcOf(0.225, 0.2), arcOf(0.195, 0.172)]
  const [low, high] = [SEAT - 0.04, 0.98]
  return loft(outside.map(([x, y], i): Spot[] => {
    const [u, v] = inside[i]!
    const end = Math.min(i, outside.length - 1 - i)
    const top = high - ([0.07, 0.035, 0.012][end] ?? 0)
    return [[x, y, low], [u, v, low], [u, v, top - 0.008], [(x + u) / 2, (y + v) / 2, top], [x, y, top - 0.008]]
  }))
}

export const barCounter = model('bar-counter', 'Comptoir de bar', 'Repas', [
  counter('usual', '1,80 × 0,62 m', 1.8),
  counter('short', '1,20 × 0,62 m', 1.2),
  counter('long', '2,40 × 0,62 m', 2.4),
])

export const barStool = model('bar-stool', 'Tabouret de bar', 'Repas', [round, backed])
