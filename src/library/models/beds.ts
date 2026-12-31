import type { LibraryPiece } from '../types'
import { block, open, oval } from '../lines'
import { move, turn } from '../mesh'
import { model, piece, type Line, type Variant } from '../model'
import { palette } from '../palette'
import { box, corners, cylinder, leg, soft } from '../solids'
import { pillow } from './cushions'

const FRAME = { side: 0.05, head: 0.08, foot: 0.02, length: 2 }
const STAND = { width: 0.45, depth: 0.38, height: 0.46 }

/** `mattress` is the width of the mattress. `stands` adds a bedside table and a lamp on each side. */
function bed(id: string, name: string, mattress: number, pillows: number, headboard: number, stands = false): Variant {
  const own = mattress + 2 * FRAME.side
  const width = own + (stands ? 2 * (STAND.width + 0.04) : 0)
  const depth = FRAME.length + FRAME.head + FRAME.foot
  const middle = (FRAME.foot - FRAME.head) / 2
  const [head, foot] = [middle + FRAME.length / 2, middle - FRAME.length / 2]
  const places = Array.from({ length: pillows }, (_, i) => (i - (pillows - 1) / 2) * (mattress / pillows))
  const wide = Math.min(0.66, mattress / pillows - 0.1)
  const fold = head - 0.62
  const bedside = (own + STAND.width) / 2 + 0.04
  const standAt = head + FRAME.head - STAND.depth / 2

  const furniture = (): LibraryPiece[] => [
    piece(palette.oak, false,
      move(soft(own, FRAME.length + FRAME.foot, 0.17, { z: 0.12, corner: 0.03, edge: 0.012 }), 0, middle - FRAME.foot / 2),
      move(soft(own, FRAME.head - 0.02, headboard - 0.12, { z: 0.12, edge: 0.014 }), 0, depth / 2 - (FRAME.head - 0.02) / 2),
      ...corners(own / 2 - 0.12, depth / 2 - 0.14, (x, y) => move(box(0.05, 0.05, 0.13), x, y))),
    piece(palette.bedding, false,
      move(soft(mattress, FRAME.length - 0.02, 0.24, { z: 0.27, corner: 0.07, edge: 0.03, steps: 3 }), 0, middle),
      // The sheet turned down over the cover.
      move(soft(mattress + 0.05, 0.24, 0.1, { z: 0.475, edge: 0.03 }), 0, fold - 0.08),
      ...places.map((x) => move(turn(pillow(wide, 0.44, 0.17), 'x', 22), x, head - 0.24, 0.53))),
    piece(palette.linen, true,
      move(soft(mattress + 0.07, fold - foot + 0.01, 0.26, { z: 0.3, corner: 0.06, edge: 0.04, steps: 3 }), 0, (fold + foot) / 2 - 0.005)),
    piece(palette.clay, false,
      move(soft(mattress + 0.09, 0.46, 0.24, { z: 0.327, edge: 0.035 }), 0, foot + 0.42)),
  ]
  const bedsides = (): LibraryPiece[] => [
    piece(palette.oak, false, ...[-bedside, bedside].map((x) => move(soft(STAND.width, STAND.depth, STAND.height - 0.14, { z: 0.14, edge: 0.008 }), x, standAt))),
    piece(palette.black, false, ...[-bedside, bedside].flatMap((x) => [
      ...corners(0.18, 0.14, (dx, dy) => leg([x + dx, standAt + dy, 0.15], [x + dx, standAt + dy, 0], 0.012, 0.009, 4)),
      move(cylinder(0.05, 0.16, 10, STAND.height, 0.012), x, standAt)])),
    piece(palette.shade, false, ...[-bedside, bedside].map((x) => move(cylinder(0.11, 0.16, 16, STAND.height + 0.14, 0.08), x, standAt))),
  ]
  const symbol = (): Line[] => [
    block(0, 0, own, depth, 0.02),
    open([-own / 2, head], [own / 2, head]),
    ...places.map((x) => block(x, head - 0.24, wide, 0.38, 0.07)),
    open([-own / 2, fold], [own / 2, fold]),
    // The corner of the cover folded back.
    open([own / 2, fold - 0.5], [own / 2 - 0.5, fold]),
    ...(stands ? [-bedside, bedside].flatMap((x) => [
      block(x, standAt, STAND.width, STAND.depth), oval(x, standAt, 0.22)]) : []),
  ]
  return { id, name, size: [width, depth, headboard], pieces: () => [...furniture(), ...(stands ? bedsides() : [])], symbol }
}

export const beds = [
  model('bed-double', 'Lit double', 'Chambre', [
    bed('usual', 'Matelas de 1,60 m', 1.6, 2, 0.95),
    bed('stands', 'Matelas de 1,60 m, avec chevets', 1.6, 2, 0.95, true),
    bed('wide', 'Matelas de 1,80 m', 1.8, 2, 0.95),
    bed('narrow', 'Matelas de 1,40 m', 1.4, 2, 0.95),
  ]),
  model('bed-single', 'Lit simple', 'Chambre', [bed('usual', 'Matelas de 0,90 m', 0.86, 1, 0.8)]),
]
