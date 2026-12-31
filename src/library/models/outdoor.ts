import { block, open, oval } from '../lines'
import { move, turn, type Mesh } from '../mesh'
import { model, piece, type Variant } from '../model'
import { palette } from '../palette'
import { bar, box, corners, soft, turned } from '../solids'

const HEIGHT = 0.74

function slatted(id: string, name: string, width: number, depth: number): Variant {
  const count = Math.round(depth / 0.1)
  const each = depth / count
  const slats = Array.from({ length: count }, (_, i) => (i + 0.5) * each - depth / 2)
  return {
    id, name, size: [width, depth, HEIGHT],
    pieces: () => [
      piece(palette.teak, true, ...slats.map((y) => move(soft(width, each - 0.008, 0.024, { z: HEIGHT - 0.024, edge: 0.004 }), 0, y))),
      piece(palette.graphite, false,
        ...corners(width / 2 - 0.06, depth / 2 - 0.06, (x, y) => move(box(0.045, 0.045, HEIGHT - 0.024), x, y)),
        ...[-1, 1].flatMap((side) => [
          move(box(width - 0.165, 0.025, 0.05, HEIGHT - 0.074), 0, side * (depth / 2 - 0.06)),
          move(box(0.025, depth - 0.165, 0.05, HEIGHT - 0.074), side * (width / 2 - 0.06), 0),
        ])),
    ],
    symbol: () => [block(0, 0, width, depth), ...slats.slice(1).map((y) => open([-width / 2, y - each / 2], [width / 2, y - each / 2]))],
  }
}

const bistro: Variant = {
  id: 'round', name: 'Bistrot ronde, 0,70 m', size: [0.7, 0.7, HEIGHT],
  pieces: () => [
    piece(palette.sage, true,
      turned([[0.344, HEIGHT - 0.022], [0.35, HEIGHT - 0.016], [0.35, HEIGHT - 0.006], [0.344, HEIGHT]], 32),
      turned([[0.2, 0], [0.2, 0.01], [0.05, 0.03], [0.022, 0.06], [0.022, HEIGHT - 0.05], [0.09, HEIGHT - 0.022]], 16)),
  ],
  symbol: () => [oval(0, 0, 0.7), oval(0, 0, 0.62)],
}

const LOUNGER = { width: 0.68, length: 2, seat: 0.33, fold: 0.28, angle: 38 }

const lounger = (id: string, name: string, raised: boolean): Variant => {
  const { width, length, seat, fold, angle } = LOUNGER
  const back = 0.72
  const hinge = (mesh: Mesh) => move(turn(mesh, 'x', raised ? angle : 0), 0, fold, seat - 0.03)
  const [head, foot] = [length / 2, -length / 2]
  return {
    id, name, size: [width, length, raised ? 0.82 : 0.44],
    pieces: () => [
      piece(palette.teak, false,
        ...[-1, 1].map((side) => move(soft(0.045, length, 0.055, { z: seat - 0.085, edge: 0.006 }), side * (width / 2 - 0.0225), 0)),
        ...corners(width / 2 - 0.0225, length / 2 - 0.22, (x, y) => move(box(0.045, 0.055, seat - 0.08), x, y)),
        ...Array.from({ length: 9 }, (_, i) => move(box(width - 0.09, 0.085, 0.02, seat - 0.05), 0, foot + 0.07 + i * 0.14)),
        hinge(move(box(width - 0.1, back - 0.02, 0.025), 0, back / 2)),
        // What holds the back up.
        ...(raised ? [-0.2, 0.2].map((x) => bar([[x, fold + 0.42, seat - 0.04], [x, fold + 0.37, seat + 0.25]], 0.012, 4)) : [])),
      piece(palette.bedding, true,
        move(soft(width - 0.08, fold - foot - 0.02, 0.07, { z: seat - 0.03, corner: 0.03, edge: 0.02 }), 0, (fold + foot) / 2),
        hinge(move(soft(width - 0.08, back - 0.03, 0.07, { z: 0.025, corner: 0.03, edge: 0.02 }), 0, back / 2)),
        hinge(move(soft(width - 0.2, 0.2, 0.05, { z: 0.085, corner: 0.03, edge: 0.02 }), 0, back - 0.16))),
    ],
    symbol: () => [
      block(0, 0, width, length, 0.02),
      open([-width / 2, fold], [width / 2, fold]),
      block(0, head - 0.24, width - 0.2, 0.2, 0.03),
      ...(raised ? [open([-width / 2, fold + 0.03], [width / 2, fold + 0.03])] : []),
    ],
  }
}

export const outdoor = [
  model('outdoor-table', 'Table de jardin', 'Extérieur', [
    slatted('usual', '1,80 × 0,90 m', 1.8, 0.9),
    slatted('large', '2,40 × 1,00 m', 2.4, 1),
    slatted('square', '0,90 × 0,90 m', 0.9, 0.9),
    bistro,
  ]),
  model('sun-lounger', 'Bain de soleil', 'Extérieur', [lounger('raised', 'Dossier relevé', true), lounger('flat', 'À plat', false)]),
]
