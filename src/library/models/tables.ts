import type { Id } from '../../core/types'
import type { Model } from '../types'
import { block, oval } from '../lines'
import { move } from '../mesh'
import { model, piece, type Variant } from '../model'
import { palette } from '../palette'
import { box, corners, cylinder, leg, soft, turned } from '../solids'

const TOP = 0.028

/** The top is thinner towards its edge, so that it looks light. */
const top = (width: number, depth: number, height: number, corner: number, steps: number) =>
  soft(width, depth, TOP, { z: height - TOP, corner, edge: 0.007, steps })

function rectangular(id: string, name: string, width: number, depth: number, height: number): Variant {
  const splay = height > 0.5 ? 0.05 : 0.03
  return {
    id, name, size: [width, depth, height],
    pieces: () => [
      piece(palette.oak, true, top(width, depth, height, 0.03, 2)),
      piece(palette.oak, false,
        move(box(width - 0.26, 0.022, 0.06), 0, depth / 2 - 0.12, height - TOP - 0.06), move(box(width - 0.26, 0.022, 0.06), 0, 0.12 - depth / 2, height - TOP - 0.06),
        ...corners(width / 2 - 0.12, depth / 2 - 0.12, (x, y) =>
          leg([x, y, height - TOP], [x + Math.sign(x) * splay, y + Math.sign(y) * splay, 0], 0.028, 0.015, 12))),
    ],
    symbol: () => [block(0, 0, width, depth, 0.03)],
  }
}

function round(id: string, name: string, width: number, height: number): Variant {
  const foot = width * 0.27
  return {
    id, name, size: [width, width, height],
    pieces: () => [
      piece(palette.oak, true, turned([[width / 2 - 0.012, height - TOP], [width / 2, height - 0.012], [width / 2, height - 0.005], [width / 2 - 0.005, height]], 40)),
      piece(palette.black, false, turned([[foot, 0], [foot, 0.012], [foot * 0.6, 0.03], [0.045, 0.1], [0.035, height * 0.5], [0.045, height - 0.09], [0.13, height - TOP]], 20)),
    ],
    symbol: () => [oval(0, 0, width)],
  }
}

/** A plain round top on four straight legs. */
function legged(id: string, name: string, width: number, height: number): Variant {
  const [at, rail] = [width * 0.28, height - TOP - 0.065]
  return {
    id, name, size: [width, width, height],
    pieces: () => [
      piece(palette.oak, true, turned([[width / 2 - 0.008, height - TOP], [width / 2, height - TOP + 0.008], [width / 2, height - 0.005], [width / 2 - 0.005, height]], 40)),
      piece(palette.oak, false,
        ...corners(at, at, (x, y) => move(cylinder(0.018, height - TOP, 16, 0, 0.024), x, y)),
        ...[-1, 1].flatMap((side) => [move(box(2 * at, 0.02, 0.065, rail), 0, side * at), move(box(0.02, 2 * at, 0.065, rail), side * at, 0)])),
    ],
    symbol: () => [oval(0, 0, width)],
  }
}

function ovalTable(): Variant {
  const [width, depth, height] = [1.9, 1, 0.75]
  return {
    id: 'oval', name: 'Ovale, 1,90 × 1,00 m', size: [width, depth, height],
    pieces: () => [
      piece(palette.oak, true, soft(width, depth, TOP, { z: height - TOP, corner: 0.48, edge: 0.007, steps: 9 })),
      piece(palette.black, false, ...[-0.45, 0.45].flatMap((x) => [
        move(cylinder(0.045, height - TOP, 12), x, 0), move(soft(0.07, 0.62, 0.02, { edge: 0.006 }), x, 0)])),
    ],
    symbol: () => [block(0, 0, width, depth, 0.48)],
  }
}

const shapes = [
  rectangular('rect', 'Rectangulaire, 1,60 × 0,90 m', 1.6, 0.9, 0.75),
  rectangular('rect-small', 'Rectangulaire, 1,20 × 0,80 m', 1.2, 0.8, 0.75),
  rectangular('rect-large', 'Rectangulaire, 2,20 × 1,00 m', 2.2, 1, 0.75),
  ovalTable(),
  round('round', 'Ronde, 1,10 m', 1.1, 0.75),
  round('round-large', 'Ronde, 1,40 m', 1.4, 0.75),
  legged('round-plain', 'Ronde à quatre pieds, 1,20 m', 1.2, 0.75),
  legged('round-small', 'Ronde à quatre pieds, 0,80 m', 0.8, 0.75),
  rectangular('low-rect', 'Basse, 1,20 × 0,60 m', 1.2, 0.6, 0.38),
  round('low-round', 'Basse ronde, 0,90 m', 0.9, 0.36),
]

/** Every table can take any of the shapes. Only the usual one differs. */
function table(id: Id, name: string, usual: string): Model {
  const first = shapes.find((shape) => shape.id === usual)!
  return model(id, name, 'Repas', [first, ...shapes.filter((shape) => shape !== first)])
}

export const tables = [table('table-rect', 'Table', 'rect'), table('table-round', 'Table ronde', 'round')]
