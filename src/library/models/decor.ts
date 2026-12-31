import { block, open, oval } from '../lines'
import { loft, move, type Mesh, type Spot } from '../mesh'
import { model, piece, type Variant } from '../model'
import { palette } from '../palette'
import { bar, ellipse, soft, turned } from '../solids'

// ---------------------------------------------------------------- rug

const PILE = 0.012

/** A field in the chosen colour with a lighter border line. */
function rug(id: string, name: string, width: number, depth: number, corner: number): Variant {
  const steps = corner > 0.3 ? 12 : 2
  const sheet = (inset: number, z: number, thick: number): Mesh =>
    soft(width - 2 * inset, depth - 2 * inset, thick, { z, corner: Math.max(corner - inset, 0.01), edge: 0.003, steps })
  return {
    id, name, size: [width, depth, PILE],
    pieces: () => [
      piece(palette.oat, true, sheet(0, 0, PILE - 0.004)),
      piece(palette.bedding, false, sheet(0.09, 0.001, PILE - 0.003)),
      piece(palette.oat, true, sheet(0.115, 0.002, PILE - 0.002)),
    ],
    symbol: () => [block(0, 0, width, depth, corner), block(0, 0, width - 0.2, depth - 0.2, Math.max(0, corner - 0.1))],
  }
}

// ---------------------------------------------------------------- lamp

const straight: Variant = {
  id: 'straight', name: 'Droit', size: [0.42, 0.42, 1.6],
  pieces: () => [
    piece(palette.black, false, turned([[0.14, 0], [0.14, 0.014], [0.03, 0.022], [0.011, 0.03], [0.011, 1.4]], 20)),
    // Open at the bottom and the top, like a real shade.
    piece(palette.shade, true, loft([[0.21, 1.27], [0.17, 1.6], [0.165, 1.6], [0.205, 1.27]].map(([radius = 0, z = 0]) => ellipse(2 * radius, 2 * radius, z, 28)), true)),
    piece(palette.bedding, false, turned([[0.02, 1.38], [0.045, 1.42], [0.045, 1.46], [0.015, 1.5]], 10)),
  ],
  symbol: () => [oval(0, 0, 0.42), oval(0, 0, 0.12), open([-0.21, 0], [0.21, 0]), open([0, -0.21], [0, 0.21])],
}

const ARC = { width: 1.25, depth: 0.36, height: 1.95 }

const arched: Variant = {
  id: 'arc', name: 'En arc', size: [ARC.width, ARC.depth, ARC.height],
  pieces: () => {
    const [foot, end] = [-ARC.width / 2 + 0.16, ARC.width / 2 - 0.18]
    const last = (128 * Math.PI) / 180
    const path = Array.from({ length: 15 }, (_, i): Spot => {
      const angle = (last * i) / 14
      return [foot + ((end - foot) * (1 - Math.cos(angle))) / (1 - Math.cos(last)), 0, 0.08 + (ARC.height - 0.092) * Math.sin(angle)]
    })
    const shade = [[0.18, 1.14], [0.172, 1.24], [0.13, 1.32], [0.05, 1.36], [0.045, 1.35], [0.122, 1.31], [0.164, 1.235], [0.172, 1.14]] as const
    return [
      piece(palette.worktop, false, move(soft(0.32, 0.22, 0.09, { corner: 0.03, edge: 0.01, steps: 2 }), foot, 0)),
      piece(palette.black, false, bar(path, 0.012, 12, 0.01), bar([path.at(-1)!, [end, 0, 1.34]], 0.004, 4)),
      piece(palette.shade, true, move(loft(shade.map(([radius, z]) => ellipse(2 * radius, 2 * radius, z, 24)), true), end, 0)),
    ]
  },
  symbol: () => {
    const [foot, end] = [-ARC.width / 2 + 0.16, ARC.width / 2 - 0.18]
    return [block(foot, 0, 0.32, 0.22, 0.03), open([foot, 0], [end, 0]), oval(end, 0, 0.36)]
  },
}

export const decor = [
  model('rug', 'Tapis', 'Séjour', [
    rug('usual', '2,40 × 1,70 m', 2.4, 1.7, 0.02),
    rug('large', '3,00 × 2,00 m', 3, 2, 0.02),
    rug('round', 'Rond, 2,00 m', 2, 2, 0.999),
    rug('runner', 'Couloir, 2,40 × 0,80 m', 2.4, 0.8, 0.02),
  ]),
  model('lamp', 'Lampadaire', 'Séjour', [straight, arched]),
]
