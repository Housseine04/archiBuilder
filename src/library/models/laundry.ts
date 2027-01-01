import type { LibraryPiece } from '../types'
import { block, cross, open, oval } from '../lines'
import { loft, move, turn, type Mesh } from '../mesh'
import { model, piece, type Line, type Variant } from '../model'
import { palette } from '../palette'
import { box, cylinder, ellipse, soft } from '../solids'

const MACHINE = { width: 0.6, depth: 0.6, height: 0.85, feet: 0.02 }
/** What the door stands out of the front. */
const DOOR = 0.04
const FRONT = DOOR - MACHINE.depth / 2

/** A shape that is built lying on the floor, upright on the front of the machine. */
const onFront = (mesh: Mesh, x: number, z: number): Mesh => move(turn(mesh, 'x', 90), x, FRONT, z)

/** A ring with a softened edge, standing on z = 0. */
function ring(outer: number, inner: number, height: number): Mesh {
  const at = (radius: number, z: number) => ellipse(2 * radius, 2 * radius, z, 32)
  return loft([at(inner, 0), at(outer, 0), at(outer, height - 0.012), at(outer - 0.012, height), at(inner + 0.006, height), at(inner, height - 0.006)], true)
}

interface Machine {
  /** Radius of the glass. */
  glass: number
  /** A washing machine has its drawer on the left, and a dryer its water tank. */
  drawer: number
  base?: number
}

/** A machine with a round door. Several can stand on top of each other. */
function front({ glass, drawer, base = 0 }: Machine): { body: Mesh[]; dark: Mesh[]; metal: Mesh[] } {
  const { width, depth, height, feet } = MACHINE
  const [middle, panel] = [base + 0.42, base + 0.765]
  return {
    body: [
      move(soft(width, depth - DOOR, height - feet, { z: base + feet, edge: 0.006 }), 0, DOOR / 2),
      onFront(soft(drawer, 0.085, 0.006, { edge: 0.002 }), 0.03 + (drawer - width) / 2, panel),
    ],
    dark: [
      move(box(width - 0.06, depth - DOOR - 0.06, feet + 0.004, base), 0, DOOR / 2),
      onFront(cylinder(glass + 0.002, 0.018, 32, 0, glass - 0.02), 0, middle),
      onFront(soft(0.13, 0.05, 0.003, { edge: 0.001 }), 0.13, panel),
      move(box(width - 0.012, 0.003, 0.003, base + 0.098), 0, FRONT - 0.001),
    ],
    metal: [
      onFront(ring(glass + 0.045, glass, DOOR), 0, middle),
      onFront(cylinder(0.026, 0.022, 20, 0, 0.022), 0.245, panel),
    ],
  }
}

const washer: Machine = { glass: 0.135, drawer: 0.19 }
const dryer: Machine = { glass: 0.165, drawer: 0.24 }

function pieces(...machines: Machine[]): LibraryPiece[] {
  const all = machines.map(front)
  return [
    piece(palette.ceramic, true, ...all.flatMap(({ body }) => body)),
    piece(palette.black, false, ...all.flatMap(({ dark }) => dark)),
    piece(palette.steel, false, ...all.flatMap(({ metal }) => metal)),
  ]
}

/** The machine with its door, and its drum seen from above. */
const casing = (): Line[] => {
  const { width, depth } = MACHINE
  return [block(0, DOOR / 2, width, depth - DOOR, 0.012), open([-0.18, FRONT], [-0.16, -depth / 2], [0.16, -depth / 2], [0.18, FRONT])]
}
const washerSymbol = (): Line[] => [...casing(), oval(0, DOOR / 2, 0.44), oval(0, DOOR / 2, 0.07)]
const dryerSymbol = (): Line[] => [...casing(), oval(0, DOOR / 2, 0.44), ...cross(0, DOOR / 2, 0.44 * Math.SQRT1_2, 0.44 * Math.SQRT1_2)]

const upright = (id: string, name: string, symbol: () => Line[], ...machines: Machine[]): Variant => ({
  id, name, size: [MACHINE.width, MACHINE.depth, MACHINE.height * machines.length],
  pieces: () => pieces(...machines.map((machine, i) => ({ ...machine, base: i * MACHINE.height }))), symbol,
})

/** Narrow, with its lid on top. */
const topLoader: Variant = {
  id: 'top', name: 'Par le dessus, 0,40 × 0,60 m', size: [0.4, 0.6, 0.87],
  pieces: () => [
    piece(palette.ceramic, true,
      move(soft(0.4, 0.596, 0.83, { z: 0.02, edge: 0.006 }), 0, 0.002),
      move(soft(0.376, 0.43, 0.02, { z: 0.85, corner: 0.02, edge: 0.006, steps: 3 }), 0, -0.07),
      move(soft(0.376, 0.115, 0.02, { z: 0.85, edge: 0.005 }), 0, 0.2225)),
    piece(palette.black, false,
      box(0.34, 0.54, 0.024),
      move(box(0.13, 0.012, 0.012, 0.852), 0, -0.287),
      move(box(0.388, 0.003, 0.003, 0.118), 0, -0.2965)),
    piece(palette.steel, false, move(cylinder(0.022, 0.018, 20, 0.852), 0.13, 0.2225), ...[-0.13, -0.08, -0.03].map((x) => move(cylinder(0.009, 0.0025, 12, 0.8675), x, 0.2225))),
  ],
  symbol: () => [block(0, 0, 0.4, 0.6, 0.012), block(0, -0.07, 0.376, 0.43, 0.02), oval(0, -0.07, 0.3), oval(0, -0.07, 0.06), open([-0.2, 0.165], [0.2, 0.165])],
}

export const laundry = [
  model('washing-machine', 'Lave-linge', 'Bains', [
    upright('usual', 'Hublot, 0,60 × 0,60 m', washerSymbol, washer),
    topLoader,
    upright('stacked', 'Sous un sèche-linge', washerSymbol, washer, dryer),
  ]),
  model('dryer', 'Sèche-linge', 'Bains', [upright('usual', 'Hublot, 0,60 × 0,60 m', dryerSymbol, dryer)]),
]
